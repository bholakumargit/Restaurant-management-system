import ATTENDANCE_RULES from '../config/attendance.js';
import Shift from '../models/Shift.js';

/**
 * 1. Marks ended scheduled shifts as absent.
 * 2. Auto-closes present shifts with no checkOut 2 hours after shift end.
 */
export async function runShiftMaintenanceJobs(now = new Date()) {
  const absentResult = await Shift.updateMany(
    {
      status: 'scheduled',
      endAt: { $lte: now },
    },
    {
      $set: { status: 'absent' },
    }
  );

  const autoCloseCutoff = new Date(
    now.getTime() - ATTENDANCE_RULES.AUTOCLOSE_AFTER_END_MINUTES * 60 * 1000
  );

  const forgottenShifts = await Shift.find({
    status: 'present',
    checkIn: { $ne: null },
    checkOut: null,
    endAt: { $lte: autoCloseCutoff },
  });

  let autoClosedCount = 0;
  for (const shift of forgottenShifts) {
    const checkOutTime = shift.endAt;
    const workedMinutes = Math.max(
      0,
      Math.round((checkOutTime.getTime() - shift.checkIn.getTime()) / 60000)
    );
    shift.checkOut = checkOutTime;
    shift.workedMinutes = workedMinutes;
    shift.autoClosed = true;
    await shift.save();
    autoClosedCount += 1;
  }

  return {
    markedAbsent: absentResult.modifiedCount || 0,
    autoClosed: autoClosedCount,
  };
}

let maintenanceTimer = null;

export function startShiftJobs() {
  void runShiftMaintenanceJobs().catch((err) => {
    console.error('Initial shift maintenance job failed:', err.message);
  });

  if (!maintenanceTimer) {
    maintenanceTimer = setInterval(() => {
      void runShiftMaintenanceJobs().catch((err) => {
        console.error('Scheduled shift maintenance job failed:', err.message);
      });
    }, ATTENDANCE_RULES.MAINTENANCE_INTERVAL_MS);
    maintenanceTimer.unref();
  }

  return maintenanceTimer;
}
