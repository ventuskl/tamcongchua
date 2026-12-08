import { findClusterByManager } from './_stores.js';

const DEFAULT_FALLBACK_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-1.5-flash'
];

async function discoverFlashModels(apiKey) {
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
    const j = await r.json();
    if (!r.ok || !Array.isArray(j.models)) return [];
    return j.models
      .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map(m => (m.name || '').replace(/^models\//, ''))
      .filter(n => /gemini/i.test(n) && /flash/i.test(n) && !/thinking|audio|tts|image/i.test(n));
  } catch {
    return [];
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Chưa cấu hình GEMINI_API_KEY trong Environment Variables trên Vercel.' });
  }

  const { managerId, storeCode, mode, images, roster, staffPeriod } = req.body || {};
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

  let prompt = '';
  if (mode === 'luyke') {
    prompt = `Trích xuất chính xác 100% số liệu từ ảnh chụp màn hình app BI "Doanh thu hợp nhất" (chế độ LŨY KẾ). Bỏ qua chữ watermark chéo nền. Trả về ĐÚNG 1 JSON object:
{"dateStr":"DD/MM/YYYY hoặc null","timeStr":"HH:MM hoặc null","elapsedDays":số nguyên hoặc null,"totalDays":số nguyên hoặc null,"lkMonth":số triệu hoặc null,"dkMonth":số triệu hoặc null,"targetMonth":số triệu hoặc null,"htMonthPct":số % hoặc null,"tlpvtcMonth":số % hoặc null,"traChamLk":số % hoặc null,"programs":[{"name":"tên tiếng Việt có dấu","unit":"DT hoặc SL","actual":số,"target":số,"htProjPct":số % dự kiến}]}
Đọc đủ mọi dòng trong bảng CHƯƠNG TRÌNH.`;
  } else if (mode === 'staff') {
    const rosterHint = Array.isArray(roster) && roster.length
      ? `Danh sách nhân viên chuẩn của siêu thị ${storeCode}: ${roster.map(r => `${r.id} - ${r.name}`).join('; ')}.`
      : '';
    const periodLabel = staffPeriod === 'realtime' ? 'REALTIME NGÀY HÔM NAY' : 'LŨY KẾ THÁNG';
    prompt = `Trích xuất chính xác 100% số liệu SỨC KHỎE NHÂN VIÊN (${periodLabel}) từ các ảnh chụp màn hình app BI / Web BI / Excel. Bỏ qua chữ watermark chéo nền.
HỖ TRỢ TỰ ĐỘNG CẢ 2 ĐỊNH DẠNG ẢNH:
- ĐỊNH DẠNG A (ẢNH DỌC THEO CHƯƠNG TRÌNH — App BI dọc): Mỗi khối là 1 chương trình thi đua (kèm Thực hiện / Target siêu thị), bên dưới liệt kê các dòng nhân viên.
- ĐỊNH DẠNG B (ẢNH MA TRẬN NGANG NHIỀU CỘT — 38+ cột): Hàng là từng Nhân viên (hoặc Ngành hàng) và các Cột là Doanh thu (SL bán, DT QĐ, Target NV, DT trả chậm, % Trả chậm, TLPVTC) + từng Ngành hàng thi đua (cột TH / Target / % HT hoặc từng cột ngành hàng riêng lẻ). Đọc thật kỹ tiêu đề từng cột từ trái sang phải, KHÔNG bỏ sót cột nào và KHÔNG lệch cột giữa các nhân viên.

QUY TẮC BẮT BUỘC:
1) LOẠI BỎ hoàn toàn dòng N/A, Chưa phân bổ, Khác, hoặc dòng Tổng siêu thị khỏi mảng staff.
2) ${rosterHint} Hãy khớp đúng mã nhân viên và họ tên tiếng Việt có dấu theo danh sách trên.
3) Đọc đủ: SL bán (slBan), DT quy đổi thực hiện (dtActual, đơn vị triệu), Target NV (dtTarget nếu có), DT trả chậm (dtTraCham, đơn vị triệu), % Trả chậm (traChamPct), TLPVTC (tlpvtcPct).
4) QUAN TRỌNG NHẤT — MẢNG "storePrograms": Đọc ĐỦ 100% TẤT CẢ các chương trình / cột ngành hàng thi đua xuất hiện trong ảnh, BAO GỒM CẢ những môn có Thực hiện = 0,00, ô trống, hoặc ghi "Chưa có số nhân viên cho chương trình này" (KHÔNG ĐƯỢC BỎ SÓT BẤT KỲ MÔN NÀO, KHÔNG phân biệt chính/phụ). Mỗi phần tử gồm tên chương trình (name), đơn vị (DT hoặc SL) và Target siêu thị (storeTarget — nếu ảnh chỉ có Target NV thì ghi storeTarget = targetNV * số NV hoặc để 0 và ghi target vào từng NV).
5) Trong mảng staff[].programs, ghi số liệu từng ngành hàng của nhân viên đó (dùng tên chương trình giống hệt trong storePrograms; nếu ô là 0 hoặc trống vẫn có thể ghi actual: 0).
Trả về ĐÚNG 1 JSON object:
{"dateStr":"DD/MM/YYYY hoặc null","timeStr":"HH:MM hoặc null","elapsedDays":số nguyên hoặc null,"totalDays":số nguyên hoặc null,"storePrograms":[{"name":"tên chương trình","unit":"DT hoặc SL","storeTarget":số target siêu thị}],"staff":[{"id":"mã NV","name":"họ tên tiếng Việt","slBan":số nguyên hoặc null,"dtActual":số triệu hoặc null,"dtTarget":số triệu hoặc null,"dtTraCham":số triệu hoặc null,"traChamPct":số % hoặc null,"tlpvtcPct":số % hoặc null,"programs":[{"name":"tên chương trình","unit":"DT hoặc SL","actual":số,"target":số}]}]}`;
  } else {
    prompt = `Trích xuất chính xác 100% số liệu từ ảnh chụp màn hình app BI "Doanh thu hợp nhất" (chế độ REALTIME HÔM NAY). Bỏ qua chữ watermark chéo nền. Trả về ĐÚNG 1 JSON object:
{"dateStr":"DD/MM/YYYY hoặc null","timeStr":"HH:MM hoặc null","timeProgressPct":số % tiến độ giờ bán hoặc null,"dtToday":số triệu hoặc null,"dkToday":số triệu hoặc null,"targetToday":số triệu hoặc null,"htTodayPct":số % hoặc null,"ssgToday":số % có dấu +/- hoặc null,"tlpvtcToday":số % hoặc null,"traChamToday":số % hoặc null,"programs":[{"name":"tên tiếng Việt có dấu","unit":"DT hoặc SL","actual":số,"target":số,"htPct":số %}]}
Đọc đủ mọi dòng trong bảng CHƯƠNG TRÌNH.`;
  }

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
    const j = await r.json().catch(() => ({}));
    return { r, j };
  }

  try {
    const envModel = (process.env.GEMINI_MODEL || '').trim();
    const candidates = [];
    if (envModel) candidates.push(envModel);
    DEFAULT_FALLBACK_MODELS.forEach(m => { if (!candidates.includes(m)) candidates.push(m); });

    let lastErr = '';
    let usedModel = '';
    let data = null;

    const tryList = async (list) => {
      for (const mdl of list) {
        const { r, j } = await callModel(mdl);
        if (r.ok) {
          const text = j?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
          const cleaned = text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
          data = JSON.parse(cleaned);
          usedModel = mdl;
          return true;
        }
        const msg = j?.error?.message || `Gemini HTTP ${r.status}`;
        lastErr = `[${mdl}] ${msg}`;
        // Retry next fallback model on high demand / 503 / 429 / 404 / deprecated
        if (r.status === 429 || r.status === 503 || r.status === 500 || r.status === 404 || /high demand|overloaded|unavailable|quota|not found|deprecated|no longer available/i.test(msg)) {
          continue;
        }
        // Hard error (e.g. invalid API key 400/403) -> stop immediately
        break;
      }
      return false;
    };

    let ok = await tryList(candidates);
    if (!ok) {
      const discovered = (await discoverFlashModels(apiKey)).filter(m => !candidates.includes(m));
      if (discovered.length) {
        ok = await tryList(discovered.slice(0, 4));
      }
    }

    if (!ok || !data) {
      return res.status(502).json({ error: lastErr || 'Tất cả model AI đều đang bận. Vui lòng bấm Đọc lại sau vài giây.' });
    }
    return res.status(200).json({ ok: true, model: usedModel, data });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Lỗi xử lý AI' });
  }
}
