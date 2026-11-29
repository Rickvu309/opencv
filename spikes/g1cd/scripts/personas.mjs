const vi = [
  ["Nguyễn Thuỳ Linh", "HCMC", "Quận Bình Thạnh, TP. Hồ Chí Minh", "Đại học Kinh tế TP. Hồ Chí Minh", ["Lumière Việt Nam", "Nami Labs", "Kite Studio"]],
  ["Trần Minh Anh", "HN", "Quận Cầu Giấy, Hà Nội", "Đại học Bách khoa Hà Nội", ["Orchard Pay", "Bamboo Cloud", "Mekong Analytics"]],
  ["Lê Hoàng Nam", "DN", "Quận Hải Châu, Đà Nẵng", "Đại học Duy Tân", ["Copperline Software", "Sông Hương Retail", "Harbor Light Studio"]],
  ["Phạm Quỳnh Chi", "HCMC", "Quận 3, TP. Hồ Chí Minh", "Đại học Ngoại thương cơ sở II", ["Lotus Bank", "Saigon Loom", "Cầu Vồng Media"]],
  ["Đặng Thành Đạt", "HN", "Quận Đống Đa, Hà Nội", "Đại học Công nghệ, ĐHQG Hà Nội", ["Northwind Row", "Tre Xanh Logistics", "Kite Studio"]],
  ["Võ Ngọc Hân", "HCMC", "TP. Thủ Đức, TP. Hồ Chí Minh", "Đại học Khoa học Tự nhiên TP. Hồ Chí Minh", ["Pho Pixel", "Alder & Finch", "Nami Labs"]],
  ["Bùi Gia Bảo", "HP", "Quận Ngô Quyền, Hải Phòng", "Đại học Hàng hải Việt Nam", ["Hanoi Harbor Foods", "Meridian Co-op", "Copperline Software"]],
  ["Hoàng Thị Mỹ Duyên", "CT", "Quận Ninh Kiều, Cần Thơ", "Đại học Cần Thơ", ["Fernhill Foods", "Brightwater Health", "Lumière Việt Nam"]],
  ["Phan Quốc Khánh", "HCMC", "Quận 7, TP. Hồ Chí Minh", "Đại học Tôn Đức Thắng", ["Orchard Pay", "Tre Xanh Logistics", "Bamboo Cloud"]],
  ["Đỗ Thảo Nguyên", "HN", "Quận Hai Bà Trưng, Hà Nội", "Đại học Kinh tế Quốc dân", ["Saigon Loom", "Cầu Vồng Media", "Lotus Bank"]],
  ["Ngô Đức Trung", "DN", "Quận Thanh Khê, Đà Nẵng", "Đại học Bách khoa, ĐH Đà Nẵng", ["Mekong Analytics", "Harbor Light Studio", "Northwind Row"]],
  ["Dương Hà My", "HCMC", "Quận Phú Nhuận, TP. Hồ Chí Minh", "Đại học Hoa Sen", ["Alder & Finch", "Pho Pixel", "Fernhill Foods"]],
  ["Lý Tuấn Kiệt", "HN", "Quận Nam Từ Liêm, Hà Nội", "Học viện Công nghệ Bưu chính Viễn thông", ["Meridian Co-op", "Brightwater Health", "Sông Hương Retail"]],
  ["Vũ Phương Thảo", "HCMC", "Quận 10, TP. Hồ Chí Minh", "Đại học Sư phạm Kỹ thuật TP. Hồ Chí Minh", ["Kite Studio", "Lumière Việt Nam", "Orchard Pay"]],
  ["Trịnh Hải Yến", "HUE", "TP. Huế, Thừa Thiên Huế", "Đại học Khoa học, Đại học Huế", ["Nami Labs", "Hanoi Harbor Foods", "Copperline Software"]],
];
const en = [
  ["Linh Nguyen", "HCMC", "Ho Chi Minh City", "University of Economics Ho Chi Minh City", ["Lumière", "Nami Labs", "Kite Studio"]],
  ["Mai Tran", "HN", "Hanoi", "Hanoi University of Science and Technology", ["Orchard Pay", "Bamboo Cloud", "Mekong Analytics"]],
  ["Daniel Pham", "DN", "Da Nang", "Duy Tan University", ["Copperline Software", "Harbor Light Studio", "Northwind Row"]],
  ["Hana Le", "HCMC", "Ho Chi Minh City", "Foreign Trade University, Campus II", ["Lotus Bank", "Saigon Loom", "Alder & Finch"]],
  ["Kevin Vo", "HN", "Hanoi", "VNU University of Engineering and Technology", ["Tre Xanh Logistics", "Kite Studio", "Meridian Co-op"]],
  ["Sophie Dang", "HCMC", "Thu Duc City", "University of Science, VNU-HCM", ["Pho Pixel", "Nami Labs", "Brightwater Health"]],
  ["Jonas Weber", "HCMC", "Ho Chi Minh City", "RMIT University Vietnam", ["Northwind Row", "Fernhill Foods", "Orchard Pay"]],
  ["Amelia Brooks", "HN", "Hanoi", "British University Vietnam", ["Alder & Finch", "Lumière", "Hanoi Harbor Foods"]],
  ["Rahul Menon", "HCMC", "Ho Chi Minh City", "Fulbright University Vietnam", ["Bamboo Cloud", "Copperline Software", "Lotus Bank"]],
  ["Chloe Martin", "DN", "Da Nang", "FPT University Da Nang", ["Harbor Light Studio", "Saigon Loom", "Mekong Analytics"]],
  ["Tomás Rivera", "HCMC", "Ho Chi Minh City", "International University, VNU-HCM", ["Meridian Co-op", "Kite Studio", "Pho Pixel"]],
  ["Priya Nair", "HN", "Hanoi", "National Economics University", ["Brightwater Health", "Orchard Pay", "Tre Xanh Logistics"]],
  ["Oliver Hughes", "HCMC", "Ho Chi Minh City", "Ton Duc Thang University", ["Fernhill Foods", "Nami Labs", "Northwind Row"]],
  ["Yuki Tanaka", "HN", "Hanoi", "Hanoi University", ["Lumière", "Hanoi Harbor Foods", "Alder & Finch"]],
  ["Fatima Haddad", "HCMC", "Ho Chi Minh City", "Hoa Sen University", ["Copperline Software", "Lotus Bank", "Bamboo Cloud"]],
];

const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");

const make = (lang, rows) =>
  rows.map(([name, , city, school, companies], i) => {
    const slug = fold(name).toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
    const parts = fold(name).toLowerCase().split(/\s+/);
    return {
      lang,
      name,
      city,
      school,
      companies,
      email: `${parts[parts.length - 1]}.${parts[0]}@example.test`,
      phone: `09${(i % 8) + 1} ${100 + i * 7} ${4000 + i * 137}`,
      site: `portfolio.example.com/${slug}`,
      nums: { a: 6 + ((i * 5) % 13), b: 18 + ((i * 7) % 43), c: 2 + ((i * 3) % 8), y: 2 + (i % 4), g: 2 + (i % 8) },
    };
  });

export const PERSONAS = [...make("vi", vi), ...make("en", en)];
export const ROLES = ["marketing", "software", "design", "finance"];
