import { KeyRound, Pencil, Plus, RefreshCw, Search, UserCheck, UserX } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import api, { errorMessage } from '../../api.js';
import Modal from '../../components/Modal.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

const ALL_ROLES = ['admin', 'manager', 'chef', 'waiter', 'cashier', 'cleaner'];
const MANAGER_ROLES = ['chef', 'waiter', 'cashier', 'cleaner'];

export default function People() {
  const { user: currentUser } = useAuth();
  const isAdmin = currentUser?.role === 'admin';
  const currentUserId = String(currentUser?.id || currentUser?._id || '');

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [showInactive, setShowInactive] = useState(false);

  const [userModal, setUserModal] = useState({ open: false, target: null });
  const [resetModal, setResetModal] = useState({ open: false, target: null });

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/users');
      setUsers(res.data?.users || []);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const filteredUsers = useMemo(() => {
    const term = search.trim().toLowerCase();
    return users.filter((u) => {
      if (!showInactive && !u.isActive) return false;
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (term) {
        const hay = `${u.name} ${u.email} ${u.specialty || ''}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [users, search, roleFilter, showInactive]);

  async function handleDeactivate(target) {
    try {
      await api.patch(`/users/${target._id}/deactivate`);
      toast.success(`${target.name} deactivated`);
      await loadUsers();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function handleReactivate(target) {
    try {
      await api.put(`/users/${target._id}`, { isActive: true });
      toast.success(`${target.name} reactivated`);
      await loadUsers();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <div className="staff-subpage">
      <section className="panel menu-controls">
        <div className="section-header">
          <div className="search-input-wrap" style={{ flex: 1 }}>
            <Search size={16} />
            <input
              type="search"
              placeholder="Search staff by name, email, specialty..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="header-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={loadUsers}>
              <RefreshCw size={15} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setUserModal({ open: true, target: null })}
            >
              <Plus size={15} />
              <span>Add Staff</span>
            </button>
          </div>
        </div>

        <div className="chip-row">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="compact-select"
            aria-label="Filter people by role"
          >
            <option value="all">All Roles</option>
            {ALL_ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
            />
            <span>Show inactive</span>
          </label>
        </div>
      </section>

      <section className="panel">
        {loading && users.length === 0 ? (
          <p className="muted">Loading staff...</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Role</th>
                  <th>Email</th>
                  <th>Specialty</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => {
                  const isElevated = u.role === 'admin' || u.role === 'manager';
                  const canManageRow = isAdmin || !isElevated;
                  const isSelf = String(u._id) === currentUserId;

                  return (
                    <tr key={u._id} className={!u.isActive ? 'is-archived' : ''}>
                      <td>
                        <strong>{u.name}</strong>
                      </td>
                      <td>
                        <span className="role-badge">{u.role}</span>
                      </td>
                      <td>{u.email}</td>
                      <td>{u.specialty || '—'}</td>
                      <td>{u.isActive ? 'Active' : 'Inactive'}</td>
                      <td>
                        {canManageRow ? (
                          <div className="header-actions">
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => setUserModal({ open: true, target: u })}
                            >
                              <Pencil size={14} />
                              <span>Edit</span>
                            </button>
                            {isAdmin && (
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                onClick={() => setResetModal({ open: true, target: u })}
                              >
                                <KeyRound size={14} />
                                <span>Reset PW</span>
                              </button>
                            )}
                            {isAdmin && !isSelf && (
                              u.isActive ? (
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={() => handleDeactivate(u)}
                                >
                                  <UserX size={14} />
                                  <span>Deactivate</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => handleReactivate(u)}
                                >
                                  <UserCheck size={14} />
                                  <span>Reactivate</span>
                                </button>
                              )
                            )}
                          </div>
                        ) : (
                          <span className="muted">Admin only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        open={userModal.open}
        onClose={() => setUserModal({ open: false, target: null })}
        title={userModal.target ? `Edit ${userModal.target.name}` : 'Add Staff Member'}
      >
        {userModal.open && (
          <UserForm
            target={userModal.target}
            isAdmin={isAdmin}
            onCancel={() => setUserModal({ open: false, target: null })}
            onSaved={async () => {
              setUserModal({ open: false, target: null });
              await loadUsers();
            }}
          />
        )}
      </Modal>

      <Modal
        open={resetModal.open}
        onClose={() => setResetModal({ open: false, target: null })}
        title={resetModal.target ? `Reset Password · ${resetModal.target.name}` : 'Reset Password'}
      >
        {resetModal.open && resetModal.target && (
          <ResetPasswordForm
            target={resetModal.target}
            onCancel={() => setResetModal({ open: false, target: null })}
            onSaved={() => setResetModal({ open: false, target: null })}
          />
        )}
      </Modal>
    </div>
  );
}

function UserForm({ target, isAdmin, onSaved, onCancel }) {
  const isEdit = Boolean(target);
  const roleOptions = isAdmin ? ALL_ROLES : MANAGER_ROLES;

  const [name, setName] = useState(target?.name || '');
  const [email, setEmail] = useState(target?.email || '');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState(target?.role || 'waiter');
  const [phone, setPhone] = useState(target?.phone || '');
  const [specialty, setSpecialty] = useState(target?.specialty || '');
  const [salary, setSalary] = useState(target?.salary ?? 0);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!isEdit && password.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }

    setBusy(true);
    try {
      const payload = {
        name: name.trim(),
        email: email.trim(),
        role,
        phone: phone.trim(),
        specialty: specialty.trim(),
        salary: Number(salary) || 0,
      };
      if (isEdit) {
        await api.put(`/users/${target._id}`, payload);
        toast.success(`Updated ${payload.name}`);
      } else {
        await api.post('/users', { ...payload, password });
        toast.success(`Created ${payload.name}`);
      }
      await onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="table-form" onSubmit={handleSubmit}>
      <label className="field">
        <span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} required disabled={busy} />
      </label>

      <label className="field">
        <span>Email</span>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          disabled={busy}
        />
      </label>

      {!isEdit && (
        <label className="field">
          <span>Password (min 8 characters)</span>
          <input
            type="password"
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            disabled={busy}
          />
        </label>
      )}

      <div className="discount-grid">
        <label className="field">
          <span>Role</span>
          <select value={role} onChange={(e) => setRole(e.target.value)} disabled={busy}>
            {roleOptions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Phone</span>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} disabled={busy} />
        </label>
      </div>

      <div className="discount-grid">
        <label className="field">
          <span>Specialty</span>
          <input value={specialty} onChange={(e) => setSpecialty(e.target.value)} disabled={busy} />
        </label>

        <label className="field">
          <span>Salary (₹)</span>
          <input
            type="number"
            min={0}
            value={salary}
            onChange={(e) => setSalary(e.target.value)}
            disabled={busy}
          />
        </label>
      </div>

      <div className="panel-actions">
        <button type="button" className="btn btn-outline" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving...' : isEdit ? 'Save Changes' : 'Create User'}
        </button>
      </div>
    </form>
  );
}

function ResetPasswordForm({ target, onSaved, onCancel }) {
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }

    setBusy(true);
    try {
      await api.put(`/users/${target._id}/password`, { newPassword });
      toast.success(`Password reset for ${target.name}`);
      onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="table-form" onSubmit={handleSubmit}>
      <label className="field">
        <span>New Password (min 8 characters)</span>
        <input
          type="password"
          minLength={8}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          required
          disabled={busy}
        />
      </label>

      <div className="panel-actions">
        <button type="button" className="btn btn-outline" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Resetting...' : 'Reset Password'}
        </button>
      </div>
    </form>
  );
}
