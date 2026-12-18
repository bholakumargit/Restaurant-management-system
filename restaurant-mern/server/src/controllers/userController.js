import User, { USER_ROLES } from '../models/User.js';

const ELEVATED_ROLES = new Set(['admin', 'manager']);

function sanitizeUser(user) {
  return {
    id: user._id,
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone,
    specialty: user.specialty,
    salary: user.salary,
    isActive: user.isActive,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export async function listUsers(req, res) {
  const filter = {};
  const { role, isActive } = req.query;

  if (role) {
    if (!USER_ROLES.includes(role)) {
      return res.status(400).json({ error: `Invalid role filter: ${role}` });
    }
    filter.role = role;
  }

  if (isActive !== undefined) {
    filter.isActive = isActive === 'true';
  }

  const users = await User.find(filter).sort({ createdAt: -1 });
  return res.status(200).json({ users: users.map(sanitizeUser) });
}

export async function getUserById(req, res) {
  const user = await User.findById(req.params.id);
  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }
  return res.status(200).json({ user: sanitizeUser(user) });
}

export async function createUser(req, res) {
  const { name, email, password, role, phone, specialty, salary, isActive } = req.body;

  if (!name || !email || !password || !role) {
    return res.status(400).json({ error: 'Name, email, password, and role are required' });
  }

  if (!USER_ROLES.includes(role)) {
    return res.status(400).json({ error: `Invalid role: ${role}` });
  }

  if (ELEVATED_ROLES.has(role) && req.user.role !== 'admin') {
    return res.status(403).json({
      error: 'Forbidden: only admins can create admin or manager accounts',
    });
  }

  const user = await User.create({
    name,
    email,
    password,
    role,
    phone,
    specialty,
    salary,
    isActive,
  });

  return res.status(201).json({ user: sanitizeUser(user) });
}

export async function updateUser(req, res) {
  const user = await User.findById(req.params.id);
  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }

  const isSelf = user._id.equals(req.user._id);
  const { password: _ignoredPassword, ...updates } = req.body || {};

  if (ELEVATED_ROLES.has(user.role) && req.user.role !== 'admin') {
    return res.status(403).json({
      error: 'Forbidden: only admins can modify admin or manager accounts',
    });
  }

  if (updates.role !== undefined) {
    if (!USER_ROLES.includes(updates.role)) {
      return res.status(400).json({ error: `Invalid role: ${updates.role}` });
    }
    if (isSelf && updates.role !== user.role) {
      return res.status(400).json({ error: 'You cannot change your own role' });
    }
    if (ELEVATED_ROLES.has(updates.role) && req.user.role !== 'admin') {
      return res.status(403).json({
        error: 'Forbidden: only admins can assign admin or manager roles',
      });
    }
  }

  if (isSelf && updates.isActive === false) {
    return res.status(400).json({ error: 'You cannot deactivate your own account' });
  }

  user.set(updates);
  await user.save();

  return res.status(200).json({ user: sanitizeUser(user) });
}

export async function deactivateUser(req, res) {
  const user = await User.findById(req.params.id);
  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }

  if (user._id.equals(req.user._id)) {
    return res.status(400).json({ error: 'You cannot deactivate your own account' });
  }

  if (ELEVATED_ROLES.has(user.role) && req.user.role !== 'admin') {
    return res.status(403).json({
      error: 'Forbidden: only admins can deactivate admin or manager accounts',
    });
  }

  user.isActive = false;
  await user.save();

  return res.status(200).json({
    message: 'User deactivated successfully',
    user: sanitizeUser(user),
  });
}

export async function resetPassword(req, res) {
  const { newPassword } = req.body || {};

  if (!newPassword || String(newPassword).length < 8) {
    return res.status(400).json({
      error: 'newPassword must be at least 8 characters long',
    });
  }

  const user = await User.findById(req.params.id).select('+password');
  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }

  user.password = String(newPassword);
  await user.save();

  return res.status(200).json({ message: 'Password reset successfully' });
}
