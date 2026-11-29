export const SECTION_TITLES = {
  vi: { exp: "Kinh nghiệm làm việc", proj: "Dự án", edu: "Học vấn", skills: "Kỹ năng", act: "Hoạt động", sum: "Giới thiệu" },
  en: { exp: "Experience", proj: "Projects", edu: "Education", skills: "Skills", act: "Activities", sum: "Summary" },
};

export const BANKS = {
  vi: {
    marketing: {
      degree: "Cử nhân Marketing",
      summary: [
        "Cử nhân Marketing yêu thích kể chuyện thương hiệu bằng dữ liệu, có kinh nghiệm vận hành kênh mạng xã hội và nội dung ngắn.",
        "Làm việc tốt trong môi trường thay đổi nhanh, quen phối hợp với đội thiết kế, bán hàng và đối tác bên ngoài.",
        "Đang tìm vị trí Marketing Executive tại một thương hiệu tiêu dùng, nơi có thể học hỏi và chịu trách nhiệm cho kết quả đo được.",
      ],
      exp: [
        { role: "Thực tập sinh Marketing", dates: "06/2025 – nay", bullets: [
          "Lên kế hoạch và triển khai {a} chiến dịch mạng xã hội, tăng {b}% lượt theo dõi trong bốn tháng, vượt chỉ tiêu quý của phòng ban.",
          "Viết kịch bản TikTok hằng tuần; 3 video đạt hơn 100.000 lượt xem, trong đó một video được đối tác thương hiệu chia sẻ lại.",
          "Phối hợp với đội thiết kế và bán hàng để chuẩn bị nội dung ra mắt bộ sưu tập thu đông, đảm bảo đúng tiến độ và ngân sách được duyệt.",
          "Theo dõi báo cáo tuần bằng Google Analytics và Meta Business Suite, đề xuất hai thay đổi về giờ đăng giúp tăng tương tác 15%.",
        ] },
        { role: "Cộng tác viên nội dung", dates: "09/2024 – 05/2025", bullets: [
          "Biên tập hơn {c} bài viết chuẩn SEO về khởi nghiệp và tài chính cá nhân, đưa 6 bài lên trang nhất Google cho từ khoá mục tiêu.",
          "Xây dựng quy trình kiểm duyệt nội dung giúp giảm thời gian xuất bản trung bình từ năm ngày xuống còn hai ngày.",
          "Hướng dẫn ba cộng tác viên mới về giọng văn thương hiệu, bảng từ khoá và cách ghi nguồn số liệu.",
          "Quản lý lịch nội dung hàng tháng trên Notion và nhắc việc cho năm người viết đúng hạn.",
        ] },
        { role: "Trợ lý sự kiện", dates: "06/2024 – 08/2024", bullets: [
          "Hỗ trợ tổ chức hai sự kiện trải nghiệm sản phẩm với khoảng 600 khách mời, kiểm soát danh sách và quà tặng tại chỗ.",
          "Thu thập phản hồi của khách bằng biểu mẫu trực tuyến và tổng hợp thành báo cáo một trang cho trưởng nhóm.",
          "Đối chiếu hoá đơn nhà cung cấp với ngân sách, phát hiện hai khoản chênh lệch và báo lại kịp thời.",
          "Soạn email cảm ơn đối tác và nhà tài trợ trong vòng 24 giờ sau mỗi sự kiện.",
        ] },
      ],
      projects: [
        { title: "Chiến dịch “Mùa hè xanh” cho cửa hàng địa phương", date: "2024", bullets: [
          "Thiết kế bộ nhận diện đơn giản và lịch đăng bài bốn tuần, tăng lượng đơn nhắn tin qua trang cửa hàng thêm 27%.",
          "Báo cáo kết quả và bài học tại: {site}",
        ] },
        { title: "Podcast sinh viên “Chuyện Nghề”", date: "2023 – 2024", bullets: [
          "Sản xuất 12 tập phỏng vấn người đi làm, đạt trung bình 800 lượt nghe mỗi tập trên các nền tảng nghe nhạc.",
          "Quản lý quy trình thu âm, biên tập và đăng tải cùng ba bạn trong nhóm.",
        ] },
      ],
      skills: "Google Analytics, Meta Business Suite, Canva, CapCut, Notion, Excel nâng cao; tiếng Anh IELTS 7.5; tiếng Nhật giao tiếp cơ bản (JLPT N4).",
      activities: [
        "Chủ nhiệm câu lạc bộ Truyền thông Sáng tạo của trường, điều phối 24 thành viên và sáu hoạt động mỗi học kỳ.",
        "Trưởng ban tổ chức chương trình “Ngày hội việc làm” với hơn 2.000 sinh viên và 45 doanh nghiệp tham dự.",
        "Tình nguyện viên Mùa hè xanh tại Bến Tre, phụ trách truyền thông và gây quỹ được 85 triệu đồng.",
      ],
    },
    software: {
      degree: "Kỹ sư Công nghệ thông tin",
      summary: [
        "Lập trình viên web có {y} năm kinh nghiệm với TypeScript, React và Node.js, quen làm việc theo sprint hai tuần.",
        "Ưu tiên mã nguồn dễ đọc, kiểm thử tự động và tài liệu ngắn gọn để người đến sau tiếp quản nhanh.",
        "Đang tìm vị trí kỹ sư phần mềm tại sản phẩm có người dùng thật và quy trình review mã nghiêm túc.",
      ],
      exp: [
        { role: "Kỹ sư phần mềm", dates: "03/2024 – nay", bullets: [
          "Xây dựng màn hình thanh toán bằng React và TypeScript, giảm tỷ lệ bỏ giỏ hàng {b}% sau hai tháng triển khai.",
          "Viết API Node.js xử lý trung bình {c}.000 yêu cầu mỗi giờ, thêm bộ nhớ đệm giúp giảm thời gian phản hồi từ 420 ms xuống 160 ms.",
          "Thiết lập kiểm thử tích hợp chạy trong CI, bắt được 14 lỗi hồi quy trước khi lên môi trường thật.",
          "Review mã hằng ngày cho hai thành viên mới và viết hướng dẫn cài đặt môi trường phát triển.",
        ] },
        { role: "Lập trình viên thực tập", dates: "07/2023 – 02/2024", bullets: [
          "Chuyển 30 màn hình quản trị từ jQuery sang React, giữ nguyên hành vi và bổ sung kiểm thử cho các biểu mẫu chính.",
          "Tối ưu truy vấn PostgreSQL cho trang báo cáo, giảm thời gian tải từ chín giây xuống hai giây.",
          "Tham gia trực hỗ trợ sản phẩm luân phiên và xử lý {a} yêu cầu từ khách hàng nội bộ.",
          "Ghi lại quy trình triển khai bằng Docker để cả nhóm có thể lặp lại mà không cần người hướng dẫn.",
        ] },
        { role: "Cộng tác viên mã nguồn mở", dates: "2022 – 2023", bullets: [
          "Đóng góp 11 pull request cho một thư viện biểu mẫu, gồm sửa lỗi nhập tiếng Việt có dấu trong ô văn bản.",
          "Viết thêm ví dụ và tài liệu bằng tiếng Việt, được người bảo trì gộp vào bản phát hành chính.",
          "Trả lời câu hỏi của người dùng mới trên kênh thảo luận mỗi tuần.",
          "Cài đặt quy trình kiểm tra định dạng tự động để các đóng góp sau này đồng nhất.",
        ] },
      ],
      projects: [
        { title: "Ứng dụng quản lý chi tiêu cá nhân", date: "2024", bullets: [
          "Làm một mình phần giao diện, API và cơ sở dữ liệu; có {c}00 người dùng thử trong ba tháng đầu.",
          "Mã nguồn và bản chạy thử: {site}",
        ] },
        { title: "Công cụ kiểm tra chính tả tiếng Việt", date: "2023", bullets: [
          "Phát hiện thiếu hoặc sai dấu thanh bằng quy tắc âm tiết, đạt độ chính xác 91% trên 500 câu thử.",
          "Đóng gói thành tiện ích dòng lệnh chạy được trên macOS và Windows.",
        ] },
      ],
      skills: "TypeScript, React, Node.js, PostgreSQL, Docker, Git, Playwright, Vitest; tiếng Anh đọc hiểu tài liệu kỹ thuật tốt.",
      activities: [
        "Mentor nhóm sinh viên năm nhất về lập trình web, tổ chức buổi workshop cho 60 bạn.",
        "Tham gia ban kỹ thuật cuộc thi hackathon của trường, hỗ trợ 18 đội hoàn thành bản demo.",
        "Viết blog kỹ thuật về xử lý tiếng Việt trong biểu mẫu, hơn 5.000 lượt đọc.",
      ],
    },
    design: {
      degree: "Cử nhân Thiết kế đồ hoạ",
      summary: [
        "Nhà thiết kế sản phẩm quan tâm đến chi tiết nhỏ, từ khoảng cách chữ đến cách một thông báo lỗi nói với người dùng.",
        "Quen làm từ nghiên cứu, phác thảo đến bàn giao cho kỹ sư, và kiểm tra lại bản dựng thật.",
        "Mong muốn tham gia nhóm sản phẩm nhỏ, nơi thiết kế và kỹ thuật cùng ngồi một bàn.",
      ],
      exp: [
        { role: "Nhà thiết kế sản phẩm", dates: "05/2024 – nay", bullets: [
          "Thiết kế lại luồng đăng ký ba bước còn hai bước, tăng tỷ lệ hoàn tất thêm {b}% theo số liệu A/B trong sáu tuần.",
          "Xây dựng bộ thành phần dùng chung trong Figma với {c}0 thành phần và quy ước đặt tên, được kỹ sư dùng làm nguồn chuẩn.",
          "Thực hiện 18 buổi phỏng vấn người dùng và tổng hợp thành bản đồ vấn đề cho cả nhóm.",
          "Kiểm tra bản dựng trên điện thoại thật, ghi lại 23 chênh lệch và theo dõi đến khi được sửa.",
        ] },
        { role: "Thực tập sinh thiết kế", dates: "08/2023 – 04/2024", bullets: [
          "Thiết kế bảy màn hình cho ứng dụng đặt lịch, từ khung dây đến bản mẫu có thể bấm.",
          "Viết lại nội dung các thông báo lỗi bằng giọng văn thân thiện, giảm số yêu cầu hỗ trợ liên quan {a}%.",
          "Chuẩn bị tài nguyên và bản ghi chú bàn giao rõ ràng cho nhóm kỹ sư.",
          "Tham gia họp đánh giá thiết kế mỗi tuần và ghi lại quyết định.",
        ] },
        { role: "Nhà thiết kế tự do", dates: "2021 – 2023", bullets: [
          "Làm bộ nhận diện cho {c} cửa hàng nhỏ, gồm logo, bảng màu, bao bì và trang giới thiệu đơn giản.",
          "Thống nhất phạm vi và mốc thanh toán bằng văn bản trước mỗi dự án, không phát sinh tranh chấp nào.",
          "Giữ liên lạc đều với khách hàng và giao bản sửa trong vòng hai ngày làm việc.",
          "Xây dựng danh mục tác phẩm trực tuyến, thu hút phần lớn khách hàng mới.",
        ] },
      ],
      projects: [
        { title: "Nghiên cứu lại bản đồ xe buýt thành phố", date: "2024", bullets: [
          "Đề xuất bản đồ tuyến theo màu và ký hiệu đơn giản, thử với 20 người đi xe buýt thường xuyên.",
          "Bài viết quá trình làm việc: {site}",
        ] },
        { title: "Bộ chữ Việt hoá cho áp phích", date: "2022", bullets: [
          "Điều chỉnh vị trí dấu thanh cho bảy kiểu chữ mở để áp phích không bị cắt dấu.",
          "Chia sẻ tệp và hướng dẫn sử dụng miễn phí cho cộng đồng thiết kế.",
        ] },
      ],
      skills: "Figma, Illustrator, Photoshop, prototyping, nghiên cứu người dùng, thiết kế hệ thống, kiểm thử khả năng sử dụng, HTML và CSS cơ bản.",
      activities: [
        "Thành viên câu lạc bộ thiết kế, tổ chức triển lãm tác phẩm sinh viên với 400 lượt tham quan.",
        "Cố vấn thiết kế cho hai dự án tình nguyện của tổ chức phi lợi nhuận địa phương.",
        "Diễn giả buổi chia sẻ về dấu tiếng Việt trong thiết kế chữ.",
      ],
    },
    finance: {
      degree: "Cử nhân Tài chính",
      summary: [
        "Nhân viên phân tích tài chính chú trọng sự chính xác, quen làm báo cáo hằng tháng và mô hình dự báo trên Excel.",
        "Giải thích số liệu bằng ngôn ngữ đơn giản cho người không làm tài chính.",
        "Quan tâm đến vai trò phân tích kế hoạch và ngân sách tại doanh nghiệp vừa và nhỏ.",
      ],
      exp: [
        { role: "Nhân viên phân tích tài chính", dates: "02/2024 – nay", bullets: [
          "Lập báo cáo ngân sách hằng tháng cho {a} phòng ban, rút ngắn thời gian chốt số từ sáu ngày xuống bốn ngày.",
          "Xây dựng mô hình dự báo dòng tiền 12 tháng trên Excel, sai số trung bình dưới {b}% so với thực tế.",
          "Đối chiếu sổ phụ với sổ cái, tìm ra ba khoản bút toán trùng tổng cộng 420 triệu đồng.",
          "Trình bày kết quả quý cho ban giám đốc bằng bản tóm tắt một trang và hai biểu đồ.",
        ] },
        { role: "Thực tập sinh kế toán", dates: "06/2023 – 01/2024", bullets: [
          "Nhập và kiểm tra hơn {c}00 chứng từ mỗi tháng, tỷ lệ sai sót giảm còn dưới 1%.",
          "Hỗ trợ lập tờ khai thuế giá trị gia tăng và theo dõi hạn nộp trên bảng tính chung.",
          "Chuẩn hoá danh mục tài khoản trong bảng tính để các bạn sau dùng lại.",
          "Gọi điện nhắc nhà cung cấp gửi hoá đơn còn thiếu, thu được 92% hồ sơ đúng hạn.",
        ] },
        { role: "Trợ giảng môn Nguyên lý kế toán", dates: "2022 – 2023", bullets: [
          "Hướng dẫn nhóm 35 sinh viên làm bài tập tình huống và chấm bài giữa kỳ.",
          "Soạn bộ câu hỏi ôn tập kèm đáp án giải thích từng bước.",
          "Tổ chức buổi giải đáp trước kỳ thi, có 80% sinh viên tham dự.",
          "Thu thập phản hồi cuối kỳ và điều chỉnh cách giảng cho khoá sau.",
        ] },
      ],
      projects: [
        { title: "Mô hình định giá cổ phiếu cho cuộc thi sinh viên", date: "2023", bullets: [
          "Xây dựng mô hình chiết khấu dòng tiền cho một doanh nghiệp bán lẻ, đạt giải ba toàn trường.",
          "Bảng tính và báo cáo: {site}",
        ] },
        { title: "Bảng theo dõi chi tiêu cho hộ kinh doanh", date: "2022", bullets: [
          "Thiết kế bảng tính phân loại chi tiêu và cảnh báo khi vượt ngân sách, dùng thử tại ba cửa hàng.",
          "Viết hướng dẫn một trang cho chủ cửa hàng không quen dùng Excel.",
        ] },
      ],
      skills: "Excel nâng cao, Power BI, SQL cơ bản, mô hình tài chính, kế toán quản trị; chứng chỉ ACCA hoàn thành năm môn; tiếng Anh IELTS 7.0.",
      activities: [
        "Thủ quỹ câu lạc bộ Tài chính, quản lý ngân sách 90 triệu đồng cho 14 sự kiện.",
        "Tình nguyện viên hướng dẫn người cao tuổi dùng ví điện tử an toàn.",
        "Thành viên đội thi phân tích tình huống đầu tư cấp thành phố.",
      ],
    },
  },
  en: {
    marketing: {
      degree: "BA in Marketing",
      summary: [
        "Marketing graduate who likes telling brand stories with data, with hands-on experience running social channels and short-form content.",
        "Comfortable in fast-changing teams and used to working with designers, sales and outside partners.",
        "Looking for a Marketing Executive role at a consumer brand where results are measured and owned.",
      ],
      exp: [
        { role: "Marketing Intern", dates: "Jun 2025 – now", bullets: [
          "Planned and ran {a} social campaigns and grew followers by {b}% in four months, beating the department's quarterly target.",
          "Wrote weekly TikTok scripts; three videos passed 100,000 views and one was reshared by a brand partner.",
          "Worked with design and sales to prepare the autumn collection launch content on schedule and within the approved budget.",
          "Tracked weekly reports in Google Analytics and Meta Business Suite and proposed two posting-time changes that lifted engagement 15%.",
        ] },
        { role: "Content Contributor", dates: "Sep 2024 – May 2025", bullets: [
          "Edited more than {c} SEO articles on startups and personal finance and moved six to page one for their target keywords.",
          "Built a review workflow that cut average publishing time from five days to two.",
          "Coached three new contributors on brand voice, keyword sheets and how to cite figures.",
          "Managed the monthly content calendar in Notion and kept five writers on deadline.",
        ] },
        { role: "Events Assistant", dates: "Jun 2024 – Aug 2024", bullets: [
          "Helped run two product experience events with about 600 guests, managing the guest list and gifts on site.",
          "Collected guest feedback through online forms and turned it into a one-page report for the team lead.",
          "Matched supplier invoices against the budget and flagged two discrepancies in time.",
          "Sent thank-you emails to partners and sponsors within 24 hours of every event.",
        ] },
      ],
      projects: [
        { title: "Summer campaign for a local shop", date: "2024", bullets: [
          "Designed a simple identity and a four-week posting plan that raised order messages through the shop page by 27%.",
          "Results and lessons: {site}",
        ] },
        { title: "Student career podcast", date: "2023 – 2024", bullets: [
          "Produced 12 interviews with working people, averaging 800 listens per episode across platforms.",
          "Ran recording, editing and publishing with three classmates.",
        ] },
      ],
      skills: "Google Analytics, Meta Business Suite, Canva, CapCut, Notion, advanced Excel; English IELTS 7.5; basic conversational Japanese (JLPT N4).",
      activities: [
        "President of the university creative media club, coordinating 24 members and six activities each semester.",
        "Led the organising committee of a campus job fair with more than 2,000 students and 45 employers.",
        "Summer volunteer in Ben Tre, in charge of communications and raising 85 million VND.",
      ],
    },
    software: {
      degree: "BEng in Information Technology",
      summary: [
        "Web developer with {y} years of experience in TypeScript, React and Node.js, used to two-week sprints.",
        "Favours readable code, automated tests and short documents so the next person can take over quickly.",
        "Looking for a software engineer role on a product with real users and a serious code review culture.",
      ],
      exp: [
        { role: "Software Engineer", dates: "Mar 2024 – now", bullets: [
          "Built the checkout screens in React and TypeScript, cutting cart abandonment by {b}% within two months of release.",
          "Wrote a Node.js API handling about {c},000 requests an hour and added caching that cut response time from 420 ms to 160 ms.",
          "Set up integration tests in CI that caught 14 regressions before they reached production.",
          "Reviewed code daily for two new teammates and wrote the setup guide for the development environment.",
        ] },
        { role: "Developer Intern", dates: "Jul 2023 – Feb 2024", bullets: [
          "Moved 30 admin screens from jQuery to React, kept behaviour identical and added tests for the main forms.",
          "Tuned PostgreSQL queries behind the reports page and cut load time from nine seconds to two.",
          "Joined the support rotation and resolved {a} internal customer requests.",
          "Documented the Docker deployment so the team could repeat it without a guide.",
        ] },
        { role: "Open-source Contributor", dates: "2022 – 2023", bullets: [
          "Contributed 11 pull requests to a forms library, including a fix for typing accented Vietnamese in text inputs.",
          "Added examples and Vietnamese documentation that the maintainer merged into the main release.",
          "Answered questions from new users on the discussion channel every week.",
          "Set up automated formatting checks so later contributions stayed consistent.",
        ] },
      ],
      projects: [
        { title: "Personal expense tracker", date: "2024", bullets: [
          "Built the interface, API and database alone, with {c}00 testers in the first three months.",
          "Source code and live demo: {site}",
        ] },
        { title: "Vietnamese spelling checker", date: "2023", bullets: [
          "Detects missing or wrong tone marks using syllable rules, with 91% accuracy on 500 test sentences.",
          "Packaged as a command-line tool that runs on macOS and Windows.",
        ] },
      ],
      skills: "TypeScript, React, Node.js, PostgreSQL, Docker, Git, Playwright, Vitest; reads technical documentation in English with ease.",
      activities: [
        "Mentored first-year students in web development and ran a workshop for 60 of them.",
        "Joined the engineering team of the campus hackathon and helped 18 teams finish a demo.",
        "Wrote a technical blog on handling Vietnamese in forms, with more than 5,000 reads.",
      ],
    },
    design: {
      degree: "BA in Graphic Design",
      summary: [
        "Product designer who cares about small details, from letter spacing to how an error message talks to the user.",
        "Used to working from research and sketches through hand-off, and checking the real build afterwards.",
        "Wants to join a small product team where design and engineering sit at the same table.",
      ],
      exp: [
        { role: "Product Designer", dates: "May 2024 – now", bullets: [
          "Redesigned a three-step sign-up flow into two steps and raised completion by {b}% in a six-week A/B test.",
          "Built a shared Figma component set of {c}0 components with naming rules that engineers now use as the source of truth.",
          "Ran 18 user interviews and turned them into a problem map for the whole team.",
          "Checked builds on real phones, logged 23 differences and followed each one until it was fixed.",
        ] },
        { role: "Design Intern", dates: "Aug 2023 – Apr 2024", bullets: [
          "Designed seven screens for a booking app, from wireframes to a clickable prototype.",
          "Rewrote error messages in a friendlier voice and cut related support requests by {a}%.",
          "Prepared assets and clear hand-off notes for the engineering team.",
          "Joined the weekly design review and recorded every decision.",
        ] },
        { role: "Freelance Designer", dates: "2021 – 2023", bullets: [
          "Created identities for {c} small shops, including logo, palette, packaging and a simple landing page.",
          "Agreed scope and payment milestones in writing before each project and had no disputes.",
          "Stayed in regular contact with clients and delivered revisions within two working days.",
          "Built an online portfolio that brought in most new clients.",
        ] },
      ],
      projects: [
        { title: "City bus map study", date: "2024", bullets: [
          "Proposed a colour-coded route map with simple symbols and tested it with 20 regular riders.",
          "Write-up of the process: {site}",
        ] },
        { title: "Vietnamese poster type kit", date: "2022", bullets: [
          "Adjusted tone-mark positions in seven open typefaces so posters do not clip diacritics.",
          "Shared the files and a usage guide for free with the design community.",
        ] },
      ],
      skills: "Figma, Illustrator, Photoshop, prototyping, user research, design systems, usability testing, basic HTML and CSS.",
      activities: [
        "Design club member who organised a student exhibition with 400 visits.",
        "Design advisor for two volunteer projects at a local nonprofit.",
        "Speaker at a talk on Vietnamese diacritics in type design.",
      ],
    },
    finance: {
      degree: "BA in Finance",
      summary: [
        "Financial analyst who values accuracy, used to monthly reporting and forecast models in Excel.",
        "Explains numbers in plain language to people who do not work in finance.",
        "Interested in planning and budgeting roles at small and mid-sized companies.",
      ],
      exp: [
        { role: "Financial Analyst", dates: "Feb 2024 – now", bullets: [
          "Prepared monthly budget reports for {a} departments and shortened the close from six days to four.",
          "Built a 12-month cash-flow forecast in Excel with an average error under {b}% against actuals.",
          "Matched the subledger to the general ledger and found three duplicate entries worth 420 million VND.",
          "Presented the quarter to the board with a one-page summary and two charts.",
        ] },
        { role: "Accounting Intern", dates: "Jun 2023 – Jan 2024", bullets: [
          "Entered and checked more than {c}00 vouchers a month and brought the error rate below 1%.",
          "Helped prepare VAT returns and tracked filing deadlines on a shared sheet.",
          "Standardised the chart of accounts in the workbook so later interns could reuse it.",
          "Phoned suppliers about missing invoices and received 92% of documents on time.",
        ] },
        { role: "Teaching Assistant, Principles of Accounting", dates: "2022 – 2023", bullets: [
          "Guided a group of 35 students through case exercises and marked midterm papers.",
          "Wrote a revision question set with step-by-step answers.",
          "Ran a Q&A session before the exam that 80% of students attended.",
          "Collected end-of-term feedback and adjusted the approach for the next class.",
        ] },
      ],
      projects: [
        { title: "Equity valuation model for a student contest", date: "2023", bullets: [
          "Built a discounted cash flow model for a retailer and won third prize university-wide.",
          "Workbook and report: {site}",
        ] },
        { title: "Spending tracker for small shops", date: "2022", bullets: [
          "Designed a sheet that sorts spending and warns when the budget is passed, tested in three shops.",
          "Wrote a one-page guide for owners who are new to Excel.",
        ] },
      ],
      skills: "Advanced Excel, Power BI, basic SQL, financial modelling, management accounting; ACCA five papers passed; English IELTS 7.0.",
      activities: [
        "Treasurer of the Finance Club, managing a 90 million VND budget across 14 events.",
        "Volunteer teaching older adults to use e-wallets safely.",
        "Member of a city-level investment case competition team.",
      ],
    },
  },
};
