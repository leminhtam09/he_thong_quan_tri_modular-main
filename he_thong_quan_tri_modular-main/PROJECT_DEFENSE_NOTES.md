# PROJECT DEFENSE NOTES

## 1. Tổng quan project

Đây là một hệ thống quản trị dự án dành cho nhóm học tập hoặc nhóm phát triển phần mềm. Người dùng đăng ký, khai báo kỹ năng cá nhân, tham gia project, theo dõi thành viên và tạo task. Khi task được tạo, hệ thống phân tích tiêu đề và mô tả để nhận diện kỹ năng cần thiết, sau đó xếp hạng tối đa ba thành viên phù hợp dựa trên kỹ năng và workload hiện tại.

Điểm quan trọng của sản phẩm là AI chỉ đóng vai trò đề xuất. Leader vẫn phải xác nhận ứng viên AI hoặc Override bằng một ứng viên khác và ghi lý do. Nhờ vậy, quyết định cuối cùng vẫn có kiểm soát của con người và có lịch sử để audit.

## 2. Công nghệ sử dụng

| Công nghệ | Vai trò trong project | Vì sao cần dùng |
|---|---|---|
| HTML5 | Tạo các trang auth, onboarding, dashboard, project, task, member, profile và analytics. | Cung cấp cấu trúc giao diện trực tiếp cho ứng dụng web. |
| JavaScript ES Modules | Tách page, component, service và business logic thành các module. | Giúp code dễ bảo trì, kiểm thử và phân chia trách nhiệm. |
| Tailwind CSS | Tạo layout, màu sắc, responsive và trạng thái giao diện. | Cho phép xây dựng giao diện nhanh bằng các utility class có sẵn. |
| Firebase Authentication | Đăng ký, đăng nhập, đăng xuất và duy trì user hiện tại. | Không phải tự xây dựng cơ chế mật khẩu và phiên đăng nhập. |
| Cloud Firestore | Lưu users, projects, projectMembers, tasks và assignmentDecisions. | Cung cấp database document, query và cập nhật realtime cho ứng dụng web. |
| Firestore Security Rules | Kiểm tra auth, role, membership, schema và quyền đọc/ghi ở server. | Không thể chỉ tin vào kiểm tra của frontend; rules là lớp bảo vệ có thẩm quyền. |
| Firebase Realtime listeners | `onSnapshot` cập nhật project, member và task khi dữ liệu thay đổi. | Các thành viên nhìn thấy trạng thái mới mà không cần refresh thủ công. |
| AI core nội bộ | Suy luận skill bằng từ khóa, chấm skill và workload, rồi chọn top 3. | Phù hợp với project demo vì dễ giải thích, có kết quả xác định và không phụ thuộc API AI bên ngoài. |
| Node.js test runner | Chạy các test trong thư mục `tests`. | Kiểm tra invariant nguồn, Skill Catalog và thuật toán AI. |
| Mermaid.js | Mô tả flowchart trong tài liệu bảo vệ. | Giúp trình bày luồng xử lý một cách trực quan. |

Project hiện có các trang HTML chạy bằng JavaScript module. File `js/Authpage.jsx` là entry point React tương thích còn giữ lại, trong khi luồng đang được dùng thực tế là `auth.html` kết hợp `js/pages/authPage.js`.

## 3. Luồng hoạt động chính của sản phẩm

1. Người dùng mở website và được `authPage.js` kiểm tra trạng thái đăng nhập.
2. Người dùng đăng ký hoặc đăng nhập bằng Firebase Authentication.
3. `authGuard.js` lắng nghe user hiện tại, tạo document hồ sơ trong collection `users` nếu đây là lần đầu đăng nhập, rồi đọc profile.
4. Nếu profile chưa có ít nhất một kỹ năng hợp lệ, user bị chuyển tới `onboarding.html`.
5. Component `skillMatrix.js` hiển thị catalog kỹ năng. Người dùng chọn skill và level, sau đó `UserService` chuẩn hóa dữ liệu rồi lưu vào Firestore.
6. Khi onboarding hoàn tất, user được vào dashboard. Dashboard đăng ký listener project, task và member để hiển thị số project, số người, task chờ duyệt, task hoàn thành và workload.
7. Người có quyền quản lý mở `projects.html` để tạo project. `FirestoreService.createProject` kiểm tra profile, chuẩn hóa dữ liệu, sau đó ghi project và membership leader trong cùng một batch.
8. Leader hoặc owner có thể thêm thành viên bằng email. Hệ thống tìm user, yêu cầu hồ sơ người đó có skill hợp lệ, kiểm tra quyền trong transaction rồi tạo document `projectMembers`.
9. Leader tạo task trong `tasks.html`. Form không chọn assignee ở bước đầu; `FirestoreService.createTask` tạo task với status `pending_approval`, assignment method `ai_pending` và trạng thái phân tích `processing`.
10. `TaskService.createTaskWithAI` lấy task đã tạo, phân tích title/description bằng `analyzeRequiredSkills`, rồi tải song song members và các task của project.
11. AI loại member ngoài project, member không có skill và member không đạt level tối thiểu. Với ứng viên còn lại, AI tính điểm skill 55%, khả dụng 25% và cân bằng workload 20%, sau đó sắp xếp và lấy tối đa ba người.
12. Kết quả được giới hạn kích thước và ghi lại vào task: required skills, suggestions, suggestion user ids và lý do không có ứng viên nếu cần.
13. Leader mở phần review. Leader có thể bấm Approve một người nằm trong danh sách AI hoặc dùng Override để chọn thành viên hợp lệ khác và nhập lý do.
14. `_decideAssignment` dùng transaction để kiểm tra task vẫn đang `pending_approval`, người chọn thuộc project, profile có skill và người thao tác có quyền. Transaction cập nhật task sang `assigned` và tạo một document `assignmentDecisions` làm audit.
15. Thành viên được giao có thể cập nhật `in_progress`, `completed` hoặc `cancelled`. Dashboard và analytics nhận thay đổi từ Firestore listener rồi render lại giao diện.

## 4. Flowchart hoạt động của hệ thống

```mermaid
flowchart TD
    A[Người dùng mở website] --> B{Đã đăng nhập?}
    B -- Chưa --> C[Đăng ký hoặc đăng nhập Firebase Auth]
    C --> D{Xác thực thành công?}
    D -- Không --> E[Hiển thị lỗi xác thực]
    E --> C
    D -- Có --> F[authGuard tạo/đọc hồ sơ users]
    B -- Có --> F
    F --> G{Đã hoàn tất onboarding và có skill hợp lệ?}
    G -- Chưa --> H[Chọn skill và level cá nhân]
    H --> I[UserService chuẩn hóa và lưu users]
    I --> J[Dashboard]
    G -- Rồi --> J[Dashboard]

    J --> K[Đọc project/member/task realtime từ Firestore]
    K --> L{Chọn chức năng}
    L --> M[Quản lý project]
    L --> N[Quản lý member]
    L --> O[Quản lý task]
    L --> P[Analytics]

    M --> M1[Tạo project và Skill Matrix]
    M1 --> M2[Kiểm tra dữ liệu và quyền]
    M2 --> M3[Batch ghi projects + projectMembers]
    M3 --> K

    N --> N1[Tìm user theo email]
    N1 --> N2{User có skill hợp lệ?}
    N2 -- Không --> N3[Thông báo không thể thêm member]
    N2 -- Có --> N4{Người thao tác có quyền manager?}
    N4 -- Không --> N5[Từ chối bởi service/rules]
    N4 -- Có --> N6[Transaction tạo projectMembers]
    N6 --> K

    O --> O1[Leader nhập title, description, deadline, priority, số giờ]
    O1 --> O2[Tạo task pending_approval]
    O2 --> O3[AI chuẩn hóa title + description]
    O3 --> O4{Nhận diện required skills?}
    O4 -- Không --> O5[Lưu lý do cần mô tả chi tiết hơn]
    O4 -- Có --> O6[Lấy members và task hiện có]
    O6 --> O7[Lọc skill/level và tính workload]
    O7 --> O8[Tính điểm: skill 55% + availability 25% + balance 20%]
    O8 --> O9[Sắp xếp và lấy top 3 suggestions]
    O5 --> O10[Ghi kết quả AI vào task]
    O9 --> O10
    O10 --> O11[Leader review]
    O11 --> O12{Approve AI hay Override?}
    O12 -- Approve --> O13[Chọn ứng viên trong danh sách AI]
    O12 -- Override --> O14[Chọn member hợp lệ và nhập lý do]
    O13 --> O15{Transaction kiểm tra task, quyền và member}
    O14 --> O15
    O15 -- Không hợp lệ --> O16[Thông báo lỗi, task vẫn pending]
    O15 -- Hợp lệ --> O17[Task assigned + tạo assignmentDecision]
    O17 --> O18[Member cập nhật in_progress/completed/cancelled]
    O18 --> K

    P --> P1[Chọn project]
    P1 --> P2[Nghe task và member realtime]
    P2 --> P3[Tính tỷ lệ hoàn thành và workload]
    P3 --> P4[Render biểu đồ và thanh tải]
```

## 5. Câu hỏi giám khảo và câu trả lời mẫu

### Nhóm 1: Tổng quan project

**1. Project của em giải quyết vấn đề gì?**

Project giúp nhóm quản lý project, thành viên và task trong một nơi. Điểm nổi bật là hỗ trợ Leader chọn người làm task dựa trên kỹ năng và workload thay vì phân công hoàn toàn thủ công.

**2. Vì sao em chọn đề tài này?**

Vì trong nhóm phát triển phần mềm, phân công sai người hoặc dồn quá nhiều task cho một người là vấn đề thực tế. Đề tài cho phép em kết hợp quản lý dữ liệu, phân quyền, realtime và một thuật toán hỗ trợ quyết định.

**3. Người dùng chính của hệ thống là ai?**

Người dùng chính là thành viên nhóm dự án và Leader. Thành viên cập nhật kỹ năng, xem task và cập nhật tiến độ; Leader quản lý project, member và quyết định assignment.

**4. AI trong project có tự động quyết định thay Leader không?**

Không. AI chỉ đưa ra tối đa ba gợi ý. Leader phải Approve hoặc Override, vì dữ liệu kỹ năng và workload không thể phản ánh toàn bộ yếu tố thực tế như giao tiếp hoặc ưu tiên cá nhân.

### Nhóm 2: Kiến trúc hệ thống

**5. Project được chia thành những phần nào?**

Frontend gồm HTML và JavaScript page module. Lớp service gồm UserService, ProjectService, MemberService và TaskService. FirestoreService là lớp truy cập dữ liệu, còn `aiCore.js` chứa thuật toán phân tích và xếp hạng.

**6. Vì sao em tách page, service và internal AI thành các file riêng?**

Page chỉ xử lý DOM và event. Service đóng gói thao tác nghiệp vụ và database. AI core chỉ xử lý dữ liệu đầu vào và trả kết quả. Cách tách này giúp thay đổi giao diện mà ít ảnh hưởng database hoặc thuật toán.

**7. Dữ liệu đi từ giao diện đến database như thế nào?**

Event của page đọc dữ liệu form, gọi service tương ứng, service chuẩn hóa và kiểm tra quyền, sau đó FirestoreService gọi Firebase SDK. Firestore Rules tiếp tục kiểm tra ở phía server trước khi chấp nhận ghi.

**8. Vì sao dùng cập nhật realtime?**

Project, member và task có thể bị thay đổi bởi nhiều người. `onSnapshot` giúp các page nhận thay đổi ngay, giảm việc refresh thủ công và làm dashboard phản ánh tình trạng hiện tại.

**9. Nếu có nhiều listener thì có nguy cơ gì?**

Có thể tăng số lần đọc và làm tốn tài nguyên nếu không hủy listener. Code lưu các hàm unsubscribe trong Map và hủy listener project không còn quyền hoặc project không còn trong danh sách. Khi mở project/member mới, listener cũ cũng được hủy.

### Nhóm 3: Code và validation

**10. `normalizeSkills` dùng để làm gì?**

Hàm đối chiếu skill với catalog, kiểm tra level, loại skill không hợp lệ và loại bản ghi trùng skillId. Nó tạo ra schema thống nhất cho profile, member và AI.

**11. Vì sao không cho nhập skill cá nhân tự do?**

Skill cá nhân dùng catalog chuẩn để AI có thể so sánh bằng skillId. Nếu mỗi người nhập một cách khác nhau như `React`, `ReactJS` hoặc `react js`, việc đối chiếu sẽ không ổn định.

**12. Skill Matrix của project khác gì skill cá nhân?**

Skill cá nhân mô tả năng lực của user và bị giới hạn bởi catalog. Skill Matrix của project mô tả yêu cầu dự án, có thể chứa skill tùy chỉnh như Python hoặc Unity. Hai loại dữ liệu có mục đích khác nhau nên được chuẩn hóa bằng hai service riêng.

**13. Hệ thống xử lý skill rỗng như thế nào?**

Profile không được lưu nếu sau chuẩn hóa không còn skill. Project không chấp nhận skill có tên rỗng. Task không có required skill thì không đề xuất ứng viên và lưu lý do để Leader bổ sung mô tả.

**14. Hệ thống xử lý dữ liệu trùng như thế nào?**

`normalizeSkills` dùng Map để bỏ skill cá nhân trùng. Skill Matrix dùng Set để chặn trùng tên và hậu tố id khi hai tên khác nhau tạo cùng slug. Firestore Rules cũng kiểm tra tính duy nhất của Skill Matrix.

**15. Vì sao phải escape HTML khi render?**

Tên, email, mô tả và lý do AI là dữ liệu có thể đến từ người dùng hoặc database. Các hàm `escapeHtml` chuyển ký tự đặc biệt thành entity trước khi đưa vào `innerHTML`, giảm nguy cơ chèn HTML/JavaScript ngoài ý muốn.

**16. Nếu form bị submit nhiều lần thì sao?**

Các handler khóa nút submit trong lúc chờ Promise và mở lại khi lỗi hoặc hoàn tất. Tuy nhiên, transaction và rules vẫn là lớp bảo vệ cuối cùng nếu có nhiều request đồng thời.

### Nhóm 4: Thuật toán AI

**17. Vì sao em chọn thuật toán từ khóa thay vì gọi một mô hình AI bên ngoài?**

Thuật toán từ khóa phù hợp phạm vi project vì không cần API key, không phát sinh chi phí, dễ test và dễ giải thích trong buổi bảo vệ. Đổi lại, đây là heuristic nên chưa hiểu ngữ nghĩa sâu như mô hình ngôn ngữ.

**18. AI nhận diện required skill như thế nào?**

AI ghép title và description, bỏ dấu, chuyển thường, sau đó duyệt catalog. Nếu nội dung chứa alias của skill, skill đó được thêm vào requiredSkills. Các tín hiệu như security, architecture hoặc performance làm level tối thiểu là Senior; tín hiệu simple/basic làm level Junior; mặc định là Middle.

**19. Vì sao AI chỉ xét thành viên trong project?**

Task thuộc một project nên chỉ member của project đó mới có quyền và bối cảnh để thực hiện. Việc bắt đầu từ danh sách memberships cũng tránh đề xuất nhầm người ngoài project.

**20. Điều kiện một ứng viên đủ tiêu chuẩn là gì?**

Ứng viên phải có hồ sơ skill hợp lệ và đạt ít nhất level tối thiểu cho mọi required skill. Chỉ cần thiếu một skill hoặc thấp hơn một level thì bị loại trước khi tính workload.

**21. Công thức điểm của AI là gì?**

Điểm cuối = điểm skill × 55% + điểm khả dụng × 25% + điểm cân bằng workload × 20%. Điểm khả dụng giảm theo số task đang làm, số giờ ước tính và deadline gần; điểm cân bằng workload phản ánh mức sử dụng 40 giờ tham chiếu.

**22. Vì sao phải tính workload chứ không chỉ chọn người có skill cao nhất?**

Chọn người giỏi nhất nhưng đang quá tải có thể làm task trễ. Kết hợp skill với workload tạo ra đề xuất cân bằng hơn. Trong trường hợp đồng điểm, hệ thống ưu tiên người có tổng số giờ hiện tại thấp hơn.

**23. Nếu không nhận diện được skill hoặc không có ứng viên thì sao?**

Task vẫn được giữ lại, không bị xóa. Hệ thống lưu `noEligibleCandidateReason`, hiển thị lý do cho Leader và cho phép xử lý thủ công nếu cần.

**24. AI lỗi giữa chừng có làm mất task không?**

Không. Task được tạo trước khi AI chạy với trạng thái processing. Nếu phân tích lỗi, catch gọi `markTaskAIAnalysisFailed`; nếu việc ghi trạng thái lỗi cũng thất bại, task ban đầu vẫn được đọc lại và bảo toàn.

### Nhóm 5: Database và Authentication

**25. Dữ liệu được lưu ở đâu?**

Dữ liệu nằm trong Cloud Firestore, gồm các collection `users`, `projects`, `projectMembers`, `tasks` và `assignmentDecisions`. Firebase Authentication lưu thông tin xác thực; Firestore lưu hồ sơ và dữ liệu nghiệp vụ.

**26. Vì sao cần collection `projectMembers` riêng?**

Đây là collection quan hệ giữa user và project. Nó cho phép query các project một user tham gia, kiểm tra membership trong rules và lưu role riêng cho từng project.

**27. Nếu collection chưa tồn tại thì sao?**

Firestore là database document nên collection sẽ xuất hiện khi document đầu tiên được ghi. Các lệnh đọc collection rỗng trả về snapshot rỗng; code xử lý bằng mảng rỗng và hiển thị trạng thái chưa có dữ liệu.

**28. Vì sao dùng transaction khi approve task hoặc thêm member?**

Các thao tác này cần đọc trạng thái hiện tại rồi ghi nhiều document liên quan. Transaction giúp kiểm tra task chưa bị Leader khác xử lý, member chưa tồn tại và quyền còn hợp lệ trước khi commit; nếu dữ liệu thay đổi đồng thời, transaction có thể retry hoặc thất bại thay vì ghi sai.

**29. Authentication hoạt động như thế nào?**

Firebase Auth xử lý đăng ký, đăng nhập và sign out. `onAuthStateChanged` cung cấp user hiện tại. `authGuard` đồng bộ user đó với hồ sơ Firestore và quyết định redirect theo trạng thái onboarding.

**30. Nếu đăng nhập sai thì giao diện xử lý ra sao?**

Promise bị bắt trong `catch`, mã lỗi phổ biến được chuyển thành thông báo tiếng Việt, lỗi được hiển thị và nút submit được bật lại. User vẫn ở trang auth để thử lại.

**31. API key Firebase nằm ở frontend có nguy hiểm không?**

Firebase web config không phải mật khẩu database; nó dùng để xác định project. Bảo mật thực sự nằm ở Authentication và Firestore Rules. Tuy vậy, production vẫn cần giới hạn domain, rà soát rules và không đưa secret server-side vào frontend.

**32. Firestore Rules bảo vệ những gì?**

Rules kiểm tra user đã đăng nhập, profile có skill hợp lệ, project membership, role admin/owner/leader, schema của skill và suggestion, cũng như điều kiện assignment. Assignment decision được cho đọc theo project nhưng không được update hoặc delete.

### Nhóm 6: Lỗi, bottleneck và bảo mật

**33. Bottleneck lớn nhất của hệ thống là gì?**

Một số màn hình tải dữ liệu theo nhiều project. Với số project/member/task lớn, nhiều query và listener client có thể làm tăng lượt đọc, thời gian render và bộ nhớ. Đây là điểm cần theo dõi khi mở rộng.

**34. UI có thể bị freeze không?**

Code không có vòng lặp vô hạn và các thao tác Firebase là bất đồng bộ. Tuy nhiên, việc render bảng bằng `innerHTML` và tính workload bằng nhiều lần `filter` có thể chậm nếu dữ liệu rất lớn. Có thể phân trang, giới hạn query và tính toán theo Map ở phiên bản sau.

**35. Xóa project có giới hạn gì?**

Client lấy memberships và tasks rồi xóa bằng một batch. Code chủ động từ chối nếu có hơn 450 document phụ thuộc để tránh vượt giới hạn batch của Firestore và để giữ thao tác an toàn. Dự án lớn nên dùng Cloud Function hoặc job server-side.

**36. Có xử lý mất mạng chưa?**

Code có callback lỗi và thông báo trên một số page, nhưng chưa có hàng đợi offline, retry có kiểm soát hoặc banner trạng thái mạng thống nhất. Đây là hạn chế hiện tại.

**37. Vì sao không cho member tự đổi assignment?**

Assignment là quyết định quản trị nên chỉ Leader, owner hoặc admin được Approve/Override. Member chỉ được cập nhật status của task đã giao cho chính mình.

**38. Nếu hai Leader cùng approve một task thì sao?**

Transaction đọc task và yêu cầu status là `pending_approval` cùng `assignedTo` là null. Request commit trước sẽ chuyển task sang assigned; request còn lại đọc trạng thái mới và bị từ chối.

**39. Project hiện tại còn hạn chế gì?**

AI hiện là heuristic từ khóa, chưa hiểu ngữ nghĩa sâu; workload dùng mốc tham chiếu 40 giờ; phân quyền chưa có mô hình chi tiết theo nhiều loại vai trò; realtime nhiều project có thể tăng lượt đọc; xử lý offline và logging tập trung còn hạn chế.

**40. Nếu có thêm thời gian em sẽ cải tiến gì?**

Em sẽ thêm pagination và query theo phạm vi, tối ưu listener, bổ sung retry/offline state, hoàn thiện role/permission, thêm test integration cho Firestore Rules, và thay heuristic bằng một lớp AI server-side có kiểm soát chi phí.

## 6. Những điểm mạnh của project

- Có luồng Authentication và auth guard rõ ràng.
- Có onboarding bắt buộc để AI không chấm ứng viên khi hồ sơ thiếu kỹ năng.
- Có catalog skill và chuẩn hóa dữ liệu, giúp so sánh bằng skillId nhất quán.
- Có phân tách page, service, Firestore và AI core.
- Dùng Firestore realtime cho project, member và task.
- Dùng transaction cho các thao tác nhạy cảm như thêm member, chỉnh Skill Matrix và quyết định assignment.
- AI không tự động ghi đè quyết định của con người; Leader luôn có bước Approve hoặc Override.
- Có collection `assignmentDecisions` lưu lịch sử lựa chọn và lý do Override.
- Có escape dữ liệu trước khi render nhiều vùng HTML động.
- Có Firestore Rules kiểm tra auth, role, membership và schema ở phía server.
- Có dashboard và analytics để xem task hoàn thành và workload.
- Có test cho AI core, Skill Matrix và các source invariant quan trọng.

## 7. Những hạn chế hiện tại

- Heuristic AI phụ thuộc alias/từ khóa, có thể bỏ sót cách diễn đạt không nằm trong bảng rule.
- AI hiện chỉ dùng dữ liệu đang có trong Firestore và chưa có mô hình dự báo deadline hoặc năng suất.
- `PROJECT_SKILL_LEVELS` của project có `Intermediate`, trong khi thông báo lỗi của hàm chuẩn hóa hiện chưa liệt kê level này; đây là điểm cần đồng bộ thông điệp.
- Một số page dùng nhiều listener theo project, có thể tốn lượt đọc khi quy mô dữ liệu tăng.
- Xóa project theo batch phía client bị giới hạn khoảng 450 document phụ thuộc.
- Chưa có xử lý offline/retry thống nhất và chưa có notification realtime riêng.
- Một số lỗi chỉ được hiển thị bằng `alert` hoặc `console.error`, chưa có hệ thống thông báo UX thống nhất.
- Chưa thấy test end-to-end cho toàn bộ luồng Firebase Auth và Firestore Rules trong trình duyệt.
- Phân quyền hiện tập trung vào admin, owner và leader; chưa có permission matrix chi tiết hơn.

## 8. Hướng phát triển trong tương lai

1. Tách tác vụ xóa dữ liệu lớn sang Cloud Function hoặc backend job.
2. Thêm pagination, query giới hạn và cache để giảm reads/re-render.
3. Bổ sung trạng thái online/offline, retry có backoff và thông báo lỗi thống nhất.
4. Hoàn thiện permission matrix cho admin, owner, leader và member.
5. Thêm realtime notification khi được giao task hoặc khi task đổi trạng thái.
6. Mở rộng analytics với velocity, burndown và lịch sử workload.
7. Cho phép export báo cáo project và lịch sử assignment.
8. Bổ sung test integration cho Security Rules và test end-to-end trên các page chính.
9. Đưa AI vào backend/Cloud Function để bảo vệ logic, giới hạn chi phí và dễ thay model.
10. Đồng bộ thông báo level project, đặc biệt là `Intermediate`, giữa frontend, service và rules.

## 9. Các file đã được thêm comment

### JavaScript

- `js/firebase.js`
- `js/authGuard.js`
- `js/projectSession.js`
- `js/skillCatalog.js`
- `js/skillMatrix.js`
- `js/ai-engine.js`
- `js/Authpage.jsx`
- `js/components.js`
- `js/services/UserService.js`
- `js/services/MemberService.js`
- `js/services/ProjectService.js`
- `js/services/TaskService.js`
- `js/services/AIService.js`
- `js/services/ProjectSkillMatrixService.js`
- `js/services/FirestoreService.js`
- `js/services/internal/aiCore.js`
- `js/pages/authPage.js`
- `js/pages/onboardingPage.js`
- `js/pages/profilePage.js`
- `js/pages/membersPage.js`
- `js/pages/projectsPage.js`
- `js/pages/tasksPage.js`
- `js/pages/dashboardPage.js`
- `js/pages/analyticsPage.js`

### HTML và Security Rules

- `index.html`
- `auth.html`
- `onboarding.html`
- `projects.html`
- `tasks.html`
- `members.html`
- `profile.html`
- `analytics.html`
- `firestore.rules`

Các file `package.json`, `package-lock.json`, CSS build/generated, test và file cấu hình deployment không được thay đổi để tránh ảnh hưởng dependency, build hoặc hành vi chạy hiện tại.

## 10. Câu trả lời ngắn khi được hỏi về phạm vi thay đổi

“Em chỉ bổ sung comment giải thích và tạo tài liệu bảo vệ. Logic, tên biến, tên hàm, import/export, route, cấu hình Firebase và luồng xử lý gốc được giữ nguyên. Những phần kiểm tra quyền và validation trong code hiện tại vẫn được giữ ở cả service lẫn Firestore Rules.”
