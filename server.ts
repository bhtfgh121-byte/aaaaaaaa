import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.use(express.json({ limit: '1mb' }));

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

type LookupCategory = 'unit_cost' | 'selling_price' | 'land_price' | 'price_index' | 'legal_regulation';

interface BenchmarkRequest {
  category: LookupCategory;
  projectType: string;
  location: string;
  buildingGrade?: string;
  scope?: string;
  radiusKm?: number;
  description?: string;
  customQuery?: string;
}

interface CitationSource {
  title?: string;
  url: string;
}

app.post('/api/lookup-benchmark', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'Chưa cấu hình GEMINI_API_KEY trên máy chủ. Vui lòng kiểm tra Settings > Secrets.',
      });
      return;
    }

    const body = req.body as Partial<BenchmarkRequest>;
    const category: LookupCategory =
      body.category === 'unit_cost' ||
      body.category === 'selling_price' ||
      body.category === 'land_price' ||
      body.category === 'price_index' ||
      body.category === 'legal_regulation'
        ? body.category
        : 'unit_cost';
    const projectType = String(body.projectType || 'Nhà chung cư thương mại').slice(0, 160);
    const location = String(body.location || 'TP. Hồ Chí Minh').slice(0, 140);
    const buildingGrade = String(body.buildingGrade || 'Cấp I').slice(0, 40);
    const scope = String(body.scope || '').slice(0, 120);
    const radiusKm = Number.isFinite(Number(body.radiusKm)) && Number(body.radiusKm) > 0 ? Number(body.radiusKm) : null;
    const description = String(body.description || '').slice(0, 260);
    const customQuery = String(body.customQuery || '').slice(0, 260);

    const contextLine = [
      scope ? `Phạm vi/Phân khúc: ${scope}` : '',
      radiusKm ? `Bán kính khảo sát: ${radiusKm} km quanh vị trí` : '',
      description ? `Mô tả chi tiết: ${description}` : '',
      customQuery ? `Ghi chú bổ sung: ${customQuery}` : '',
    ]
      .filter(Boolean)
      .join('. ');

    const promptMap: Record<LookupCategory, string> = {
      unit_cost: `Tra cứu suất vốn đầu tư và đơn giá xây dựng mới nhất tại Việt Nam (theo Bộ Xây dựng QĐ 510/QĐ-BXD, QĐ 816/QĐ-BXD hoặc quyết định công bố mới nhất) cho loại công trình: "${projectType}", cấp công trình: "${buildingGrade}", khu vực: "${location}". ${contextLine}
Hãy nêu rõ:
1. Khoảng suất vốn đầu tư / đơn giá xây dựng (triệu đồng/m2 sàn) — tách riêng phần xây dựng và thiết bị nếu có.
2. Năm công bố, số hiệu quyết định/văn bản.
3. Gợi ý 1 con số đại diện (triệu đồng/m2) ở dòng cuối theo đúng định dạng: [[SUGGESTED_VALUE: số_thực | triệu đồng/m2]] (ví dụ [[SUGGESTED_VALUE: 11.8 | triệu đồng/m2]]).`,
      selling_price: `Tra cứu mặt bằng benchmark giá bán / giá thuê bất động sản sơ cấp & thứ cấp mới nhất tại khu vực "${location}" cho loại hình "${projectType}". ${contextLine}
Hãy nêu rõ:
1. Khoảng giá phổ biến hiện tại theo phân khúc (triệu đồng/m2 thông thủy hoặc USD/m2/tháng nếu là thuê), liệt kê tên một số dự án so sánh lân cận (nếu tìm được).
2. Xu hướng cung cầu và tỷ lệ hấp thụ gần đây.
3. Gợi ý 1 con số benchmark đại diện (triệu đồng/m2 thông thủy chưa VAT) ở dòng cuối theo đúng định dạng: [[SUGGESTED_VALUE: số_thực | triệu đồng/m2]] (ví dụ [[SUGGESTED_VALUE: 62.5 | triệu đồng/m2]]).`,
      land_price: `Tra cứu GIÁ ĐẤT mới nhất tại khu vực "${location}" phục vụ lập FS dự án "${projectType}". ${contextLine}
Hãy tách rõ cả 3 nguồn dữ liệu nếu tìm thấy:
1. Bảng giá đất Nhà nước mới nhất theo Luật Đất đai 2024 (triệu đồng/m2) và số hiệu quyết định UBND tỉnh/thành phố.
2. Giá đất thị trường giao dịch / rao bán đất dự án hoặc đất thương mại dịch vụ lân cận (triệu đồng/m2).
3. Nhận định chênh lệch giữa bảng giá đất NN và giá thị trường.
4. Gợi ý 1 con số giá đất đại diện (triệu đồng/m2) ở dòng cuối theo đúng định dạng: [[SUGGESTED_VALUE: số_thực | triệu đồng/m2]] (ví dụ [[SUGGESTED_VALUE: 28.5 | triệu đồng/m2]]).`,
      price_index: `Tra cứu chỉ số giá xây dựng (Construction Price Index - I_XD) và lạm phát chi phí vật liệu xây dựng công bố mới nhất của Bộ Xây dựng / Sở Xây dựng "${location}" cho loại công trình "${projectType}". ${contextLine}
Hãy nêu rõ:
1. Tốc độ tăng chỉ số giá xây dựng bình quân năm gần nhất (% / năm).
2. Xu hướng giá thép, xi măng, cát đá, nhân công.
3. Gợi ý 1 mức % trượt giá bình quân/năm để đưa vào tính dự phòng trượt giá G_DP2 ở dòng cuối theo đúng định dạng: [[SUGGESTED_VALUE: số_thực | %/năm]] (ví dụ [[SUGGESTED_VALUE: 4.5 | %/năm]]).`,
      legal_regulation: `Tra cứu các quy định pháp luật, Luật, Nghị định, Thông tư mới nhất đang có hiệu lực tại Việt Nam về lập dự án đầu tư xây dựng (BCNCKT / FS), quản lý chi phí đầu tư xây dựng (TMĐT), định mức QLDA/tư vấn, và pháp lý đất đai liên quan đến "${projectType}". ${contextLine}
Nêu rõ văn bản nào còn hiệu lực, văn bản nào đã sửa đổi/thay thế (ví dụ Nghị định 10/2021, Thông tư 11/2021, Thông tư 12/2021, Nghị định 175/2024, Luật Đất đai 2024, v.v.). Trình bày ngắn gọn, rõ ràng theo gạch đầu dòng.`,
    };

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'Bạn là chuyên gia kinh tế xây dựng & thẩm định dự án đầu tư (FS) tại Việt Nam. Luôn trả lời bằng tiếng Việt súc tích, có số liệu định lượng rõ ràng, viện dẫn số hiệu văn bản pháp luật chính xác và dùng dữ liệu mới nhất tìm được.',
      input: promptMap[category],
      tools: [{ type: 'google_search' }],
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const rawText = interaction.output_text ?? '';
    const sources: CitationSource[] = [];
    const seenUrls = new Set<string>();

    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && !seenUrls.has(ann.url)) {
                seenUrls.add(ann.url);
                sources.push({ url: ann.url, title: ann.title || ann.url });
              }
            }
          }
        }
      }
    }

    let suggestedValue: number | null = null;
    let suggestedUnit: string | null = null;
    const match = rawText.match(/\[\[SUGGESTED_VALUE:\s*([0-9]+(?:[.,][0-9]+)?)\s*\|\s*([^\]]+?)\s*\]\]/i);
    if (match) {
      const parsed = Number(match[1].replace(',', '.'));
      if (Number.isFinite(parsed) && parsed > 0) {
        suggestedValue = parsed;
        suggestedUnit = match[2].trim();
      }
    }
    const cleanText = rawText.replace(/\[\[SUGGESTED_VALUE:[^\]]+\]\]/gi, '').trim();

    res.json({
      text: cleanText,
      suggestedValue,
      suggestedUnit,
      sources,
      category,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Lỗi không xác định khi tra cứu dữ liệu online.';
    console.error('lookup-benchmark error:', message);
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FS VietBuild server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
