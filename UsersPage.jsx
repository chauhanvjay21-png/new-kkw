import React, { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';

export default function UsersPage({ currentUser, onToast }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState('staff');
  const [collegeCode, setCollegeCode] = useState('all');
  const [email, setEmail] = useState('');

  async function loadUsers() {
    setLoading(true);
    try {
      const data = await apiRequest('/api/users');
      setUsers(data.users || []);
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  async function handleCreate(e) {
    e.preventDefault();
    try {
      await apiRequest('/api/users', {
        method: 'POST',
        body: {
          user_id: userId.trim(),
          password,
          full_name: fullName.trim(),
          role,
          college_code: collegeCode,
          email: email.trim(),
        },
      });
      onToast('User created successfully');
      setUserId('');
      setPassword('');
      setFullName('');
      setEmail('');
      loadUsers();
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function handleToggle(targetId) {
    if (!window.confirm('Toggle status for this user?')) return;
    try {
      await apiRequest(`/api/users/${encodeURIComponent(targetId)}/toggle`, { method: 'PATCH' });
      onToast('User status updated');
      loadUsers();
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <h1>User Management</h1>
          <p>Create and manage staff, principals &amp; volunteers (stored in Excel Users sheet)</p>
        </div>
      </div>

      <div className="panel">
        <h3>➕ Create New User</h3>
        <form onSubmit={handleCreate}>
          <div className="form-grid">
            <div className="form-group">
              <label>User ID *</label>
              <input
                type="text"
                required
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="e.g. staff.biotech"
              />
            </div>
            <div className="form-group">
              <label>Password *</label>
              <input
                type="text"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Temporary password (min 6 chars)"
              />
            </div>
            <div className="form-group">
              <label>Full Name *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label>Role *</label>
              <select value={role} onChange={(e) => setRole(e.target.value)} required>
                <option value="principal">Principal</option>
                <option value="staff">Staff</option>
                <option value="volunteer">Volunteer</option>
              </select>
            </div>
            <div className="form-group">
              <label>College / Branch</label>
              <select value={collegeCode} onChange={(e) => setCollegeCode(e.target.value)}>
                <option value="all">All Colleges</option>
                <option value="bsc_hons_agri">B.Sc Agriculture</option>
                <option value="bsc_hons_abm">B.Sc ABM</option>
                <option value="bsc_hons_horti">B.Sc Horticulture</option>
                <option value="btech_agri_engg">B.Tech Agril. Engg</option>
                <option value="btech_biotech">B.Tech Biotechnology</option>
                <option value="btech_food">B.Tech Food Technology</option>
              </select>
            </div>
            <div className="form-group">
              <label>Registered Email * (used for OTP recovery)</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@kkwagh.edu.in"
              />
            </div>
          </div>
          <button type="submit" className="btn-primary" style={{ width: 'auto', padding: '11px 24px', marginTop: 10 }}>
            Create User
          </button>
        </form>
      </div>

      <div className="panel">
        <h3>Existing Users</h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>User ID</th>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>College</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', padding: 20, color: 'var(--text3)' }}>
                    Loading...
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.user_id}>
                    <td>
                      <strong>{u.user_id}</strong>
                    </td>
                    <td>{u.full_name}</td>
                    <td style={{ fontSize: '0.8rem', color: 'var(--text2)' }}>{u.email || '—'}</td>
                    <td>
                      <span className="badge badge-sem">{u.role}</span>
                    </td>
                    <td>{u.college_code || '—'}</td>
                    <td>
                      {u.active ? (
                        <span className="badge badge-ok">Active</span>
                      ) : (
                        <span className="badge badge-soon">Disabled</span>
                      )}
                    </td>
                    <td>
                      {u.user_id !== currentUser.user_id ? (
                        <button
                          type="button"
                          className="btn-sm btn-del"
                          onClick={() => handleToggle(u.user_id)}
                        >
                          {u.active ? 'Disable' : 'Enable'}
                        </button>
                      ) : (
                        <span style={{ color: 'var(--text3)', fontSize: '0.8rem' }}>You</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
