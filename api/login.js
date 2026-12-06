import { findClusterByManager } from './_stores.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const { managerId } = req.body || {};
  const session = findClusterByManager(managerId);
  if (!session) {
    return res.status(401).json({ error: 'Không tìm thấy mã nhân viên quản lý trong danh sách 6 kho Tam Công Chúa.' });
  }
  return res.status(200).json({ ok: true, session });
}
