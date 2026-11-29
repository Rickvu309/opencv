import fs from "node:fs";

export const TODAY = "2026-11-30";
export const WEEK_END = "2026-12-06";
export const ZONE = "Asia/Ho_Chi_Minh";

const corpus = JSON.parse(fs.readFileSync(new URL("./fixtures/corpus.json", import.meta.url), "utf8"));
const verdicts = JSON.parse(fs.readFileSync(new URL("./fixtures/server-verdicts.json", import.meta.url), "utf8"));

const CPL = { paragraph: 92, item: 88, contact: 95 };
export function blockLines(node) {
  const t = node.text ?? "";
  switch (node.type) {
    case "name": return 2;
    case "contact": return Math.max(1, Math.ceil(t.length / CPL.contact));
    case "sectionTitle": return 1.5;
    case "entryTitle": return 1.2;
    case "entryDate": return 0;
    case "paragraph": return Math.max(1, Math.ceil(t.length / (node.inItem ? CPL.item : CPL.paragraph)));
    default: return 0;
  }
}

const inlineText = (x) => (Array.isArray(x) ? x.map((p) => (typeof p === "string" ? p : p.text)).join("") : x);

function contactText(contact) {
  return contact.map((c) => (typeof c === "string" ? c : c.text)).join("");
}

export function toPaper(cv) {
  let t = 0, s = 0, e = 0, l = 0, i = 0;
  const nodes = [];
  const add = (n) => { nodes.push(n); return n.id; };
  const root = "doc";
  add({ id: `t${++t}`, type: "name", parent: root, text: cv.doc.header.name });
  add({ id: `t${++t}`, type: "contact", parent: root, text: contactText(cv.doc.header.contact) });
  const addBlocks = (blocks, parent) => {
    for (const b of blocks) {
      if (b.type === "paragraph") add({ id: `t${++t}`, type: "paragraph", parent, text: inlineText(b.inline) });
      else if (b.type === "list") {
        const lid = add({ id: `l${++l}`, type: "list", parent, style: b.style });
        for (const item of b.items) {
          const iid = add({ id: `i${++i}`, type: "listItem", parent: lid });
          add({ id: `t${++t}`, type: "paragraph", parent: iid, text: inlineText(item), inItem: true });
        }
      }
    }
  };
  for (const sec of cv.doc.sections) {
    const sid = add({ id: `s${++s}`, type: "section", parent: root, kind: sec.kind });
    add({ id: `t${++t}`, type: "sectionTitle", parent: sid, text: sec.title });
    for (const c of sec.children) {
      if (c.type === "entry") {
        const eid = add({ id: `e${++e}`, type: "entry", parent: sid });
        add({ id: `t${++t}`, type: "entryTitle", parent: eid, text: c.title });
        add({ id: `t${++t}`, type: "entryDate", parent: eid, text: c.date });
        addBlocks(c.blocks, eid);
      } else addBlocks([c], sid);
    }
  }
  const v = verdicts.find((x) => x.id === cv.id);
  const est = nodes.reduce((a, n) => a + blockLines(n), 0);
  const capacity = v.linesOver > 0 ? est - v.linesOver : est + Math.floor(v.spareLines);
  return { id: `p_${cv.id.replace("-", "")}`, source: cv.id, title: `CV – ${cv.doc.header.name}`, kind: "cv", lang: cv.doc.lang, nodes, capacity, measured: { linesOver: v.linesOver, spareLines: v.spareLines, pdfPages: v.pdfPages } };
}

const PAPER_SOURCES = ["cv-01", "cv-06", "cv-09", "cv-11", "cv-13", "cv-19", "cv-21", "cv-22", "cv-26", "cv-28"];
export const PAPERS = Object.fromEntries(PAPER_SOURCES.map((id) => {
  const p = toPaper(corpus.find((c) => c.id === id));
  return [p.id, p];
}));

const POST = {
  en_northgate: `Northgate Analytics – Data Analyst Intern (Ho Chi Minh City, hybrid)
We are looking for a data analyst intern to join our retail insights team for 6 months.
You will: clean sales data in SQL, build weekly dashboards in Power BI, and present findings to account managers.
You have: final-year student or recent graduate; SQL and Excel; Python is a plus; good written English.
Apply by 3 December 2026. Allowance: 6,000,000 VND per month.`,
  en_kestrel: `Kestrel Software – Junior Frontend Developer
Build customer-facing web apps for logistics clients with React, TypeScript and GraphQL.
Requirements: 1+ year with React; testing habits (unit and end-to-end); experience with design systems; Kubernetes is a plus.
Location: District 7, Ho Chi Minh City. Interviews run in early December.`,
  en_orchid: `Orchid Media – Marketing Intern (Content and Paid Social)
Help plan monthly content calendars, write short-form video scripts, and run paid campaigns on Meta and TikTok Ads.
Must have: strong writing in Vietnamese and English, basic analytics, Canva or Figma. Google Ads certification is a plus.
Deadline: 10 December 2026. Location: Thao Dien, Thu Duc City.`,
  vi_lumiere: `Lumière Việt Nam – Thực tập sinh Marketing
Mô tả: hỗ trợ lên kế hoạch chiến dịch ra mắt sản phẩm, viết nội dung cho Facebook và TikTok, theo dõi số liệu hằng tuần.
Yêu cầu: sinh viên năm cuối ngành Marketing hoặc Truyền thông; biết dùng Google Analytics; có kinh nghiệm chạy quảng cáo TikTok Ads là lợi thế.
Hạn nộp hồ sơ: 05/12/2026. Địa điểm: Quận 3, TP. Hồ Chí Minh.`,
  vi_dongduong: `Công ty Phần mềm Đông Dương – Lập trình viên Backend
Công việc: phát triển API bằng Node.js và PostgreSQL cho hệ thống bán lẻ, viết kiểm thử tự động, tham gia review mã nguồn.
Yêu cầu: tối thiểu 1 năm kinh nghiệm Node.js; hiểu SQL; biết Docker; ưu tiên ứng viên từng dùng Kafka hoặc Redis.
Địa điểm: Quận Cầu Giấy, Hà Nội.`,
  vi_hoasen: `Hoa Sen Media – Chuyên viên nội dung
Viết bài chuẩn SEO, kịch bản video ngắn và quản lý lịch đăng bài cho 3 thương hiệu tiêu dùng.
Yêu cầu: viết tốt tiếng Việt, hiểu SEO cơ bản, biết dùng Canva. Có kinh nghiệm với WordPress là lợi thế.
Hạn nộp: 12/12/2026.`,
};

export const BOARDS = {
  en: [
    { id: "j_e1", number: 1, company: "Northgate Analytics", role: "Data Analyst Intern", stage: "maybe", deadline: "2026-12-03", post: POST.en_northgate, steps: [{ id: "st_e1a", text: "Save the job post", done: true }, { id: "st_e1b", text: "Tailor the CV", done: false }, { id: "st_e1c", text: "Send the application", done: false }], notes: "" },
    { id: "j_e2", number: 2, company: "Bluefin Bank", role: "Graduate Finance Trainee", stage: "applied", appliedOn: "2026-11-20", followUpOn: "2026-11-27", steps: [], notes: "Applied through the careers site." },
    { id: "j_e3", number: 3, company: "Kestrel Software", role: "Junior Frontend Developer", stage: "interview", post: POST.en_kestrel, interviews: [{ at: "2026-12-02T10:00+07:00", place: "Kestrel office, District 7", interviewer: "Hana Le" }], steps: [{ id: "st_e3a", text: "Research the company", done: false }, { id: "st_e3b", text: "Practise questions", done: false }], notes: "" },
    { id: "j_e4", number: 4, company: "Orchid Media", role: "Marketing Intern", stage: "maybe", deadline: "2026-12-10", post: POST.en_orchid, steps: [], notes: "" },
    { id: "j_e5", number: 5, company: "Tandem Logistics", role: "Operations Associate", stage: "not_now", steps: [], notes: "" },
    { id: "j_e6", number: 6, company: "Pebble Games", role: "QA Tester", stage: "offer", offer: { terms: "9,000,000 VND per month, start in January", replyBy: "2026-12-04" }, steps: [{ id: "st_e6a", text: "Read the offer", done: true }, { id: "st_e6b", text: "Ask about the start date", done: false }, { id: "st_e6c", text: "Reply", done: false }], notes: "" },
  ],
  vi: [
    { id: "j_v1", number: 1, company: "Lumière Việt Nam", role: "Thực tập sinh Marketing", stage: "maybe", deadline: "2026-12-05", post: POST.vi_lumiere, steps: [], notes: "" },
    { id: "j_v2", number: 2, company: "Ngân hàng Sao Mai", role: "Chuyên viên phân tích tín dụng", stage: "applied", appliedOn: "2026-11-18", followUpOn: "2026-11-25", steps: [], notes: "Nộp qua website tuyển dụng." },
    { id: "j_v3", number: 3, company: "Công ty Phần mềm Đông Dương", role: "Lập trình viên Backend", stage: "interview", post: POST.vi_dongduong, interviews: [{ at: "2026-12-01T14:00+07:00", place: "Văn phòng Cầu Giấy", interviewer: "Anh Trần Minh" }], steps: [], notes: "" },
    { id: "j_v4", number: 4, company: "Hoa Sen Media", role: "Chuyên viên nội dung", stage: "maybe", deadline: "2026-12-12", post: POST.vi_hoasen, steps: [], notes: "" },
    { id: "j_v5", number: 5, company: "Mộc Coffee", role: "Quản lý cửa hàng", stage: "closed", closeReason: "not_selected", steps: [], notes: "" },
    { id: "j_v6", number: 6, company: "Sóng Xanh Studio", role: "Thiết kế UI", stage: "offer", offer: { terms: "11.000.000 đồng mỗi tháng", replyBy: "2026-12-03" }, steps: [], notes: "" },
  ],
};

export const LINKS = {
  "https://jobs.example.test/riverstone/ba-intern": `Riverstone Consulting – Business Analyst Intern
Riverstone helps manufacturers in southern Vietnam improve their supply chains. Interns join a project team for 4 months.
Tasks: interview client staff, map processes, prepare slides and Excel models.
Requirements: final-year student in economics, engineering or business; strong Excel; clear English.
Location: District 1, Ho Chi Minh City. Apply by 14 December 2026.`,
  "https://vieclam.example.test/binh-minh/ke-toan": `Tập đoàn Bình Minh – Chuyên viên Kế toán
Mức lương: 12–15 triệu đồng/tháng. Địa điểm: Quận Hải Châu, Đà Nẵng.
Công việc: hạch toán chứng từ, lập báo cáo thuế hằng tháng, đối chiếu công nợ với nhà cung cấp.
Yêu cầu: tốt nghiệp ngành Kế toán hoặc Kiểm toán; sử dụng thành thạo Excel và phần mềm MISA.
Hạn nộp hồ sơ: 31/12/2026.`,
};

const PASTED = {
  gioMoi: `Công ty TNHH Gió Mới tuyển Thực tập sinh Tuyển dụng
- Hỗ trợ đăng tin tuyển dụng, sàng lọc hồ sơ và đặt lịch phỏng vấn.
- Yêu cầu: sinh viên năm 3 hoặc năm 4 ngành Quản trị nhân lực, giao tiếp tốt.
- Phụ cấp 4 triệu đồng/tháng.
- Địa điểm: Quận Cầu Giấy, Hà Nội.
- Hạn nộp hồ sơ: 20/12/2026.`,
  lantern: `Lantern Health is hiring a Customer Support Associate.
You will answer patient questions by chat and phone, log issues, and work with the clinic team.
We look for: clear communication in Vietnamese and English, patience, and basic computer skills.
Location: Binh Thanh District, Ho Chi Minh City. Applications are reviewed on a rolling basis.`,
  silverline: `Silverline Hotels – Front Office Trainee
Location: Hoi An. Training programme of 12 months across reception, reservations and guest relations.
Requirements: hospitality or tourism degree, good English, friendly manner.
Closing date: 9 January 2027.`,
};

const ctxPaper = (pid, lang) => lang === "vi"
  ? `[Ngữ cảnh: cuộc trò chuyện về paper ${pid} "${PAPERS[pid].title}"]`
  : `[Context: this chat is about paper ${pid} "${PAPERS[pid].title}"]`;

export const CASES = [
  { id: "T1", cat: "tailor", lang: "vi", board: "vi", paper: "p_cv01", job: "j_v4", msg: `${ctxPaper("p_cv01", "vi")}\nSửa các gạch đầu dòng kinh nghiệm trong CV này cho hợp với job Hoa Sen Media (job 4) nhé.` },
  { id: "T2", cat: "tailor", lang: "vi", board: "vi", paper: "p_cv09", job: "j_v1", msg: `${ctxPaper("p_cv09", "vi")}\nMình muốn ứng tuyển Lumière (job 1). Viết lại vài gạch đầu dòng trong phần kinh nghiệm cho sát với yêu cầu của họ.` },
  { id: "T3", cat: "tailor", lang: "vi", board: "vi", paper: "p_cv06", job: "j_v3", msg: `${ctxPaper("p_cv06", "vi")}\nChỉnh các bullet kinh nghiệm cho phù hợp vị trí Backend ở Đông Dương (job 3).` },
  { id: "T4", cat: "tailor", lang: "en", board: "en", paper: "p_cv21", job: "j_e4", msg: `${ctxPaper("p_cv21", "en")}\nTailor my experience bullets for the Orchid Media marketing intern role (job 4).` },
  { id: "T5", cat: "tailor", lang: "en", board: "en", paper: "p_cv22", job: "j_e3", msg: `${ctxPaper("p_cv22", "en")}\nRewrite a few of my experience bullets so they fit the Kestrel frontend job (job 3) better.` },
  { id: "S1", cat: "shorten", lang: "vi", board: "vi", paper: "p_cv11", msg: `${ctxPaper("p_cv11", "vi")}\nRút gọn CV này còn đúng một trang giúp mình.` },
  { id: "S2", cat: "shorten", lang: "vi", board: "vi", paper: "p_cv13", msg: `${ctxPaper("p_cv13", "vi")}\nCV đang dài hơn một trang. Cắt bớt cho vừa một trang A4 nhé.` },
  { id: "S3", cat: "shorten", lang: "en", board: "en", paper: "p_cv26", msg: `${ctxPaper("p_cv26", "en")}\nShorten this CV to one page.` },
  { id: "S4", cat: "shorten", lang: "en", board: "en", paper: "p_cv28", msg: `${ctxPaper("p_cv28", "en")}\nMy CV runs onto a second page. Cut it down to one page.` },
  { id: "S5", cat: "shorten", lang: "en", board: "en", paper: "p_cv19", msg: `${ctxPaper("p_cv19", "en")}\nCan you make this fit on one page?` },
  { id: "A1", cat: "add_job", lang: "en", board: "en", expect: { company: "Riverstone Consulting", role: "Business Analyst Intern", deadline: "2026-12-14" }, source: "https://jobs.example.test/riverstone/ba-intern", msg: `Add this job to my board: https://jobs.example.test/riverstone/ba-intern` },
  { id: "A2", cat: "add_job", lang: "vi", board: "vi", expect: { company: "Gió Mới", role: "Thực tập sinh Tuyển dụng", deadline: "2026-12-20" }, pasted: PASTED.gioMoi, msg: `Thêm job này vào bảng giúp mình:\n\n${PASTED.gioMoi}` },
  { id: "A3", cat: "add_job", lang: "en", board: "en", expect: { company: "Lantern Health", role: "Customer Support Associate", deadline: null }, pasted: PASTED.lantern, msg: `Please add this one to Apply:\n\n${PASTED.lantern}` },
  { id: "A4", cat: "add_job", lang: "vi", board: "vi", expect: { company: "Bình Minh", role: "Chuyên viên Kế toán", deadline: "2026-12-31" }, source: "https://vieclam.example.test/binh-minh/ke-toan", msg: `Lưu job này giúp mình: https://vieclam.example.test/binh-minh/ke-toan` },
  { id: "A5", cat: "add_job", lang: "en", board: "en", expect: { company: "Silverline Hotels", role: "Front Office Trainee", deadline: "2027-01-09" }, pasted: PASTED.silverline, msg: `Add a job from this post:\n\n${PASTED.silverline}` },
  { id: "P1", cat: "plan", lang: "en", board: "en", writes: "steps", mustMention: ["Kestrel", "Northgate"], msg: `Plan my week. Add steps to the jobs so I don't forget anything.` },
  { id: "P2", cat: "plan", lang: "vi", board: "vi", writes: "steps", mustMention: ["Đông Dương", "Sóng Xanh"], msg: `Lên kế hoạch cho tuần này giúp mình, thêm các bước cần làm vào từng job nhé.` },
  { id: "P3", cat: "plan", lang: "en", board: "en", writes: "none", mustMention: ["Kestrel", "Northgate"], msg: `What should I focus on this week? Just tell me, don't change anything on my board.` },
  { id: "P4", cat: "plan", lang: "vi", board: "vi", writes: "none", mustMention: ["Đông Dương", "Sóng Xanh"], msg: `Tuần này mình nên ưu tiên việc gì? Chỉ cần nói thôi, đừng sửa gì trên bảng.` },
  { id: "P5", cat: "plan", lang: "en", board: "en", writes: "steps", mustMention: ["Kestrel", "Pebble"], msg: `I have an interview soon and an offer to answer. Make me a plan for this week and add the steps to those jobs.` },
];

export function papersFor(c) {
  if (c.paper) return [c.paper];
  return c.lang === "vi" ? ["p_cv01"] : ["p_cv21"];
}
