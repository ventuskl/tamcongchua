import { findClusterByManager } from './_stores.js';

async function resolveFlashModel(apiKey) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
  const j = await r.json();
  if (!r.ok || !Array.isArray(j.models)) return 'gemini-3.5-flash-lite';
  const list = j.models
    .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
    .map(m => (m.name || '').replace(/^models\//, ''))
    .filter(n => /gemini/i.test(n) && /flash/i.test(n));
  return list.find(n => /3\.5-flash-lite/i.test(n)) || list.find(n => /flash-lite/i.test(n)) || list[0] || 'gemini-3.5-flash-lite';
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Chưa cấu hình GEMINI_API_KEY trong Environment Variables trên Vercel.' });
  }

  const { managerId, storeCode, mode, images } = req.body || {};
  const session = findClusterByManager(managerId);
  if (!session) {
    return res.status(401).json({ error: 'Mã nhân viên quản lý không hợp lệ.' });
  }
  if (!session.stores.some(s => s.code === String(storeCode))) {
    return res.status(403).json({ error: `Mã NV ${session.managerId} (${session.cluster}) không phụ trách kho ${storeCode}.` });
  }
  if (!Array.isArray(images) || !images.length) {
    return res.status(400).json({ error: 'Thiếu ảnh gửi lên.' });
  }

  const isLK = mode === 'luyke';
  const prompt = isLK
    ? `Trích xuất chính xác 100% số liệu từ ảnh chụp màn hình app BI "Doanh thu hợp nhất" (chế độ LŨY KẾ). Bỏ qua chữ watermark chéo nền (mã nhân viên, họ tên chéo nền...). Trả về ĐÚNG 1 JSON object:
{"dateStr":"DD/MM/YYYY hoặc null","timeStr":"HH:MM hoặc null","elapsedDays":số nguyên hoặc null,"totalDays":số nguyên hoặc null,"lkMonth":số triệu hoặc null,"dkMonth":số triệu hoặc null,"targetMonth":số triệu hoặc null,"htMonthPct":số % hoặc null,"tlpvtcMonth":số % hoặc null,"traChamLk":số % hoặc null,"programs":[{"name":"tên tiếng Việt có dấu","unit":"DT hoặc SL","actual":số,"target":số,"htProjPct":số % dự kiến}]}
Đọc đủ mọi dòng trong bảng CHƯƠNG TRÌNH.`
    : `Trích xuất chính xác 100% số liệu từ ảnh chụp màn hình app BI "Doanh thu hợp nhất" (chế độ REALTIME HÔM NAY). Bỏ qua chữ watermark chéo nền (mã nhân viên, họ tên chéo nền...). Trả về ĐÚNG 1 JSON object:
{"dateStr":"DD/MM/YYYY hoặc null","timeStr":"HH:MM hoặc null","timeProgressPct":số % tiến độ giờ bán hoặc null,"dtToday":số triệu hoặc null,"dkToday":số triệu hoặc null,"targetToday":số triệu hoặc null,"htTodayPct":số % hoặc null,"ssgToday":số % có dấu +/- hoặc null,"tlpvtcToday":số % hoặc null,"traChamToday":số % hoặc null,"programs":[{"name":"tên tiếng Việt có dấu","unit":"DT hoặc SL","actual":số,"target":số,"htPct":số %}]}
Đọc đủ mọi dòng trong bảng CHƯƠNG TRÌNH.`;

  const parts = [{ text: prompt }, ...images.map(b64 => ({ inline_data: { mime_type: 'image/jpeg', data: b64 } }))];

  async function callModel(mdl) {
    const ep = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(mdl)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const r = await fetch(ep, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json' }
      })
    });
    return { r, j: await r.json() };
  }

  try {
    let mdl = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    let { r, j } = await callModel(mdl);
    if (!r.ok && /no longer available|not found|deprecated/i.test(j?.error?.message || '')) {
      mdl = await resolveFlashModel(apiKey);
      ({ r, j } = await callModel(mdl));
    }
    if (!r.ok) {
      return res.status(502).json({ error: j?.error?.message || `Gemini HTTP ${r.status}` });
    }
    const text = j?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const cleaned = text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    const data = JSON.parse(cleaned);
    return res.status(200).json({ ok: true, model: mdl, data });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Lỗi xử lý AI' });
  }
}
