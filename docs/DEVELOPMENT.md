# Phát triển và vận hành local

Chạy các lệnh từ Git root `source/` trừ khi ghi khác. [README](../README.md) có quick start. [package.json](../package.json) và [.nvmrc](../.nvmrc) xác định runtime. Dùng Node.js 26.x, bản ghim 26.13.0, và npm 12.x.

## Workspaces và Compose

- `npm ci` từ root dùng chung lockfile. `npm run dev` chạy API và web. Dùng `npm run dev:api` hoặc `npm run dev:web` khi cần tách log. `npm run build` kiểm cú pháp backend và build frontend vào `frontend/dist/`.
- [Compose](../compose.yaml) dùng MongoDB 8.0, bind loopback. `mongo` ở 27019 lưu volume development. Profile `test` mở `mongo-test` ở 27018 với tmpfs, dữ liệu biến mất khi container test dừng. Dùng [quy trình kiểm thử](TESTING.md) để tách dữ liệu.
- Compose này phục vụ local. Production cần thiết kế riêng cho xác thực MongoDB, TLS, backup, secret manager và media/email operations.

## Cấu hình môi trường

Tạo `backend/.env` từ [mẫu backend](../backend/.env.example) khi chưa có. Backend dùng Node env-file loader trong lệnh workspace. Dùng [mẫu frontend](../frontend/.env.example) khi cần đổi API base.

| Nhóm               | Cấu hình và kiểm tra                                                                                                                                                                                                                                                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Backend và MongoDB | `HOST`, `PORT`, `MONGODB_URI`, `DB_NAME`. Local mẫu dùng `mongodb://127.0.0.1:27019/recipe-hub`. `/health/live` và `/health/ready` giúp phân biệt tiến trình với kết nối DB.                                                                                                                                                                                       |
| Frontend           | `VITE_API_BASE_URL=/api/v1`. Tuỳ chỉnh upstream của Vite dev bằng `API_PROXY_TARGET` khi port backend đổi. [Vite config](../frontend/vite.config.js)                                                                                                                                                                                                               |
| Origin và cookie   | `APP_ORIGINS` là origin chính xác, phân cách dấu phẩy, không có trailing slash. `APP_PUBLIC_URL` là URL web dùng tạo link email, origin phải nằm trong allowlist. Production cần HTTPS và `CSRF_SECRET` ngẫu nhiên ít nhất 32 ký tự. [Security](SECURITY.md)                                                                                                       |
| Swagger            | `APP_DOCS_ENABLED=true` trong local. Thêm origin backend nếu dùng Try it out trực tiếp. [API](API.md)                                                                                                                                                                                                                                                              |
| Cloudinary         | Mẫu dùng `MEDIA_PROVIDER=fake`. Cấu hình Cloudinary cần `MEDIA_PROVIDER=cloudinary`, cloud name, API key, API secret, `CLOUDINARY_FOLDER_MODE=dynamic`, `IMAGE_DELIVERY_POLICY=authenticated` và root theo cấu hình dự án. Kiểm tra mode trên tài khoản được phép trước khi dùng live. [Media](MEDIA.md) · [Config validator](../backend/src/config/cloudinary.js) |
| SMTP               | Giữ `SMTP_ENABLED=false` cho local offline. Khi được phép, đặt `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM` và public URL phù hợp. Gmail hỗ trợ 465 TLS hoặc 587 yêu cầu STARTTLS. Dùng App Password mới lưu ngoài source. [Email provider](../backend/src/integrations/email-provider.js)                                                 |

Giữ giá trị thật ngoài Git. Khi báo lỗi môi trường, chia sẻ tên biến và mã lỗi đã redacted.

## Seed dữ liệu

[Script seed](../backend/scripts/recipe-hub-seed.mjs) có dataset demo 120 công thức. Kiểm offline cấu trúc và validator hiện hành:

```bash
node backend/scripts/recipe-hub-seed.mjs --check
node backend/scripts/recipe-hub-seed.mjs --validate
```

`--check-sources` có truy cập TheMealDB. Chế độ `--apply` có ghi MongoDB development local cổng 27019 và upload Cloudinary authenticated. Dùng với tài khoản, database và dữ liệu demo được phép. Có thể giới hạn lượt đầu bằng `--limit=1`. Chọn mật khẩu demo qua `RH_SEED_PASSWORD` và giữ cùng giá trị cho các lần chạy tiếp theo. Kiểm lỗi và trạng thái asset trước khi chạy lại.

```bash
node --env-file=backend/.env backend/scripts/recipe-hub-seed.mjs --apply --limit=1
```

Trong cấu hình fake offline, dùng UI tạo tài khoản và công thức văn bản. Ảnh fake có thể upload metadata nhưng không đọc được bytes qua gateway. Fixture cho test được tạo bởi suite của nó. [Testing](TESTING.md)

## Chẩn đoán và maintenance

| Tác vụ                | Cách chạy hoặc điểm kiểm tra                                                                                                                        |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| API báo chưa sẵn sàng | Kiểm `docker compose ps`, URI, DB name, port và log khởi động. Dùng `curl -i http://127.0.0.1:3000/health/ready`.                                   |
| 403 lúc ghi           | Kiểm origin và cookie cùng origin. Lấy lại CSRF sau login. [Trình tự Swagger](API.md#thử-trên-swagger-local)                                        |
| Ảnh chưa hiển thị     | Kiểm từng bước upload, Save và gateway. Phân biệt ảnh chưa gắn với lỗi quyền/provider. [Media](MEDIA.md)                                            |
| Media cleanup local   | `npm run media:cleanup -- --dry-run`. CLI chặn live/production.                                                                                     |
| Search backfill       | `node --env-file=backend/.env backend/scripts/backfill-recipe-search.js --limit=100`. Mặc định khảo sát, có `--after` để phân lô. `--apply` là ghi. |
| Social recovery       | `node --env-file=backend/.env backend/scripts/social-reconcile.js --limit=20`. Mặc định dry-run. Apply giới hạn batch và exit 2 nếu còn uncertain.  |
| SMTP connect          | Khi được cấp phép, `npm run smtp:verify -w backend -- --connect` xác minh kết nối, không gửi thư. Inbox và luồng link cần evidence riêng.           |

Với external timeout, ghi operation, thời gian, mã lỗi đã lọc và mức xác minh. Chỉ retry hữu hạn cho tác vụ an toàn và idempotent. Với kết quả ghi chưa rõ, đối soát thay vì phát lại mù. [Quyết định DEC-BE12-002](archive/README.md#các-mốc-và-tài-liệu-thay-thế)

Lệnh `node backend/scripts/social-reconcile.js --limit 20` từ root thống kê các intent bình luận, kiểm duyệt và trạng thái tài khoản cần đối soát trong database được cấu hình. Chạy mặc định là dry-run. `--apply` mới ghi. Quyết định tài khoản cũ thiếu version không đủ bằng chứng để CLI phát lại.

## Giải thích gợi ý và vận hành

Lõi gợi ý chạy trực tiếp với MongoDB. Mặc định để trống `RECOMMENDATION_LOCAL_MODEL`. Nếu môi trường đã có Ollama trên loopback cổng 11434, quản trị viên có thể cấu hình tên model sẵn có. Backend giới hạn một request đồng thời, tám request/phút mỗi process và timeout 1,8 giây. Cấu hình test dùng transport kiểm soát.

Trước rollout, so sánh index thực tế với model, kiểm tra health/readiness, HTTPS, cookie, allowlist và quyền của tài khoản DB. Worker thông báo chạy cùng API mỗi 5 giây. Worker cleanup dùng lease trong MongoDB và chỉ xử lý thư mục upload thuộc môi trường hiện tại. Xem mục triển khai miễn phí bên dưới. Khi diễn tập backup/restore, lấy bản sao có thời điểm xác định trong cửa sổ ngừng ghi, phục hồi vào database cách ly rồi so số document, index unique/TTL và các tham chiếu asset. Media provider cần phương án khôi phục riêng. Kết quả chạy local không xác nhận đã diễn tập với dữ liệu production.

Dùng `node backend/scripts/recipe-hub-seed.mjs --status` để đếm tài khoản theo identity seed, Recipe theo author và creation key, danh mục theo slug và số tên nguyên liệu khớp catalog trên MongoDB local cổng 27019. Lệnh chỉ đọc và không khởi tạo model/index hay gọi dịch vụ ảnh. Số lượng đã import có thể khác dataset đóng gói.

## Triển khai miễn phí lên Render và Vercel

Thực hiện từ Git root. [Render Blueprint](../render.yaml), [Vercel](../vercel.json) và [mẫu biến production](../backend/.env.production.example) phục vụ một API Free ở Singapore, frontend Hobby và Atlas/Cloudinary/Resend có sẵn. Không chạy seed khi build, boot hoặc rollback.

Chỉ `main` được tự động triển khai qua Git trên Vercel. Trong [cấu hình Git](https://vercel.com/docs/project-configuration/git-configuration), `**: false` chặn cả nhánh có dấu `/` và `main: true` là ngoại lệ duy nhất. Foundation CI vẫn chạy khi push và mở PR. Nhánh cũ cần nhận bản `vercel.json` này trước khi push để áp dụng quy tắc. Cấu hình này không giới hạn triển khai thủ công qua CLI.

**1. Kiểm tra trước khi mở public.** Chỉ sử dụng URI TLS/SRV của `recipehub_backend` trong secret settings hoặc file local bên ngoài Git. Trong Atlas → Database Access, giới hạn tài khoản này ở role `readWrite` cho **recipe-hub**. Trong Atlas → Network Access thêm các CIDR của chính dịch vụ tại Render → Connect → Outbound. Thêm IP quản trị tạm thời nếu cần preflight local, sau đó thu hồi. Các dải Singapore được chia sẻ và có thể có nhiều CIDR. [Render outbound IPs](https://render.com/docs/outbound-ip-addresses)

```bash
chmod 600 backend/.env.production
git check-ignore backend/.env.production
node --env-file=backend/.env.production backend/scripts/verify-atlas.js
```

Lệnh chỉ đọc readiness, role, so sánh index theo model, đếm admin active và đối chiếu mật khẩu demo công khai với các identity demo/admin active. Exit 1 yêu cầu xử lý kết quả. Không log email, hash, URI hoặc token. Bản kiểm tra 01/12 phát hiện quyền `readWriteAnyDatabase`, mười tài khoản active khớp mật khẩu demo, chưa có admin active và hai collection `auth_sessions`, `auth_tokens` chưa tồn tại.

- Trước khi mở ingress, chủ dữ liệu đổi mật khẩu từng identity demo sang giá trị riêng bằng quy trình quản trị được phê duyệt, băm Argon2id bằng helper của ứng dụng và tăng `authVersion` cho mỗi thay đổi. Giữ nguyên user ID để giữ tác giả và tham chiếu. Nếu chấp nhận việc nội dung tạm ẩn, suspension cũng có thể dùng trong giai đoạn chuẩn bị.
- Chủ dữ liệu xác nhận danh tính quản trị, mật khẩu riêng và quyền sở hữu email trước khi cấp role `admin` cho **đúng user ID đã xác nhận**, tăng `authVersion`, đăng nhập mới qua `/admin/login`. Public registration chỉ tạo user. Kiểm lại số admin và sharedDemoPassword bằng preflight. Không ban quyền admin cho nhóm tài khoản seed.
- Trên Render, API kiểm tra danh tính Atlas và quyền duy nhất `readWrite` trên `recipe-hub` trước khi khởi tạo model. Startup gọi `createIndexes()` theo model trước khi nhận HTTP. Hai collection trống/chưa có có thể được khởi tạo bằng hai factory sau trong phiên bảo trì được phê duyệt. Lệnh giới hạn vào đúng URI, dừng nếu một collection có document và giữ nguyên các index đã có. Với collection có dữ liệu, cần kiểm tra duplicate và tác động TTL riêng trước khi tạo.

```bash
node --env-file=backend/.env.production --input-type=module <<'JS'
import { isDeploymentAtlas, requireDeploymentIdentity } from './backend/src/config/atlas.js';
import { createDatabase } from './backend/src/config/database.js';
import { createSessionModel } from './backend/src/modules/auth/auth-session.model.js';
import { createTokenModel } from './backend/src/modules/auth/auth-token.model.js';
const uri = process.env.MONGODB_URI;
if (!isDeploymentAtlas(uri)) throw Error('Unexpected database');
const db = createDatabase({ NODE_ENV:'production', DB_NAME:'recipe-hub', MONGODB_URI:uri, DB_TIMEOUT_MS:10000 });
try {
  await db.connect();
  await requireDeploymentIdentity(db.connection.db);
  const models = [createSessionModel(db.connection), createTokenModel(db.connection)];
  for (const model of models) {
    if (await model.exists({})) throw Error('Collection contains data; review required');
  }
  for (const model of models) await model.createIndexes();
} finally { await db.close(); }
JS
```

**2. Cấu hình nền tảng.** Sau phê duyệt, tạo/chọn dự án Vercel Hobby từ repository, Root Directory `.`, Production Branch `main`, Node 26.x. Ghi lại origin HTTPS production thật từ Domains. Khai báo cùng giá trị, không có dấu `/` cuối, cho cả `APP_PUBLIC_URL` và `APP_ORIGINS` trong Render. Tạo Blueprint từ `render.yaml`, chọn Free/Singapore. Đưa URI Atlas, Cloudinary và hai Resend key vào trường bí mật. Blueprint tạo CSRF secret. Render cấp `PORT` và `RENDER=true`. Runtime giữ một pool tối đa 10 kết nối mỗi process và một upload đang xử lý trên Render. Node 26.13.1 phân phối cùng npm 11, nên lệnh install pin npm 12.2.3 để chạy `ci`. Vercel build cần cả devDependencies cho Vite.

Trong Vercel → Production Environment Variables, đặt `RENDER_API_ORIGIN` bằng origin HTTPS `*.onrender.com` thực tế từ Render (không path hoặc slash cuối), và `ORIGIN_PROXY_SECRET` bằng **cùng** chuỗi ngẫu nhiên base64url dài tối thiểu 32 ký tự với Render. Tạo chuỗi bằng password manager. Chỉ cấp hai biến cho production. Giữ Atlas URI, Cloudinary, Resend và CSRF secret ở backend. Middleware chỉ chuyển tiếp `/api`; `skipMiddlewareRequestBody` chuyển nguyên body đến Render. Các deep link React dùng fallback sau static files. [Vercel request body và rewrite](https://vercel.com/docs/project-configuration/vercel-json#skipmiddlewarerequestbody)

**3. Email.** Tại Resend, mỗi key có quyền Sending access, giới hạn đúng domain. Domain `notify.liems.io.vn` gửi xác minh và khôi phục; `liems.io.vn` gửi thư kiểm tra hỗ trợ theo lệnh operator. Tắt cả Open tracking và Click tracking trong tab Configuration của domain gửi xác thực. Kiểm tra region Tokyo và trạng thái verified của từng domain. Giữ nguyên MX nhận mail của TinoMail. Không cấp quyền quản trị Resend cho key trong backend. Kiểm tra một lần với UUID tạo riêng cho lượt gửi, giữ UUID đó nếu phải thử lại trong 24 giờ.

```bash
mail_run_id=$(node -p 'crypto.randomUUID()')
node --env-file=backend/.env.production backend/scripts/verify-resend.js --send "$mail_run_id"
```

Giữ giá trị `mail_run_id` cho lần thử lại. Hai thư có nội dung cố định, cùng tới `admin@liems.io.vn`. Xác nhận cả hai sự kiện Delivered trong Resend và hai thư trong TinoMail, kiểm tra From và Reply-To. Hai dòng accepted chỉ xác nhận API nhận yêu cầu. Thư xác thực thực tế dùng plain text và fragment token một lần. SMTP local tiếp tục dùng cấu hình cũ. [Resend tracking](https://resend.com/docs/dashboard/domains/tracking) · [Resend idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys)

Khi cần chuyển kết quả kiểm tra phát hành cho bộ phận hỗ trợ, operator dùng `node --env-file=backend/.env.production backend/scripts/verify-atlas.js --notify-support "$report_run_id"`, với `report_run_id` là UUID riêng và production env đầy đủ. Thư chỉ gửi trạng thái tổng hợp đến địa chỉ hỗ trợ cấu hình sẵn bằng admin key. Lệnh kiểm Atlas mặc định chỉ ghi kết quả ra terminal.

**4. Phát hành và smoke sau khi được duyệt.** Chạy `render blueprints validate render.yaml --workspace <workspace-id>` với Render CLI đã đăng nhập. Trong Vercel dùng `vercel pull --environment=production` trên máy được cấp quyền rồi `vercel build --prod` để kiểm project settings. Thư mục `.vercel/` có thể chứa secret. Duyệt diff và CI cho đúng SHA trên `main` trước lần đồng bộ đầu tiên. Render dùng `checksPass` cho các lần auto-deploy. Xem Git settings và hạn mức Hobby/Free của cả hai nền tảng trước khi bật kết nối Git.

- Mở `/health/ready` trên Render và `/api/v1/health` qua Vercel, cả hai cần 200. Gọi thẳng API qua hostname Render cần 403. Refresh `/admin/login`, `/my/meal-plans` và URL tìm kiếm; đọc đúng nội dung hoặc auth guard. Kiểm asset tĩnh thiếu trả 404 và lỗi API có body JSON.
- Dùng hai tài khoản synthetic đã phê duyệt. Đăng nhập, tải lại trang, thay đổi có CSRF, logout và kiểm thu hồi phiên. DevTools phải thấy cookie host-only `__Host-`, Secure và HttpOnly trên hostname frontend. Thử người dùng thường vào admin, kiểm 403. Dùng hình test gần giới hạn 5 MiB qua frontend, kiểm multipart, gateway và quyền đọc sau unpublish. Không đụng ảnh có sẵn. Đối chiếu các truy cập qua CDN để kiểm `no-store` và cookie trên deployment thật.
- Sau một khoảng idle tự nhiên, mở app, quan sát readiness và lần xử lý event còn chờ. Worker thông báo chạy trong API, tiếp tục từ marker đã lưu. Tác vụ nền tạm dừng khi Free ngủ. UI có thể cần tải lại một GET sau cold start; mutation có kết quả chưa rõ phải theo idempotency/reconciliation của nghiệp vụ. Không ping giữ thức, tạo cron/worker/disk trả phí hoặc chạy Ollama trong RAM 512 MB. Bộ gợi ý có fallback xác định. [Render Free](https://render.com/docs/free)

**5. Rollback.** Lưu SHA, phiên bản cấu hình và bản sao lưu Atlas đã xác minh trước rollout. Nếu có lỗi, tạm dừng auto-deploy, rollback Vercel về production deployment đã xác minh và Render về bản tương thích trong Events/Deploys. Bản backend trước WO11 chưa hỗ trợ Resend/proxy cloud, nên nếu chưa có cặp deployment tương thích hãy đóng ingress ứng dụng và giữ database nguyên trạng cho tới khi sửa. Tắt `MEDIA_CLEANUP_ENABLED` khi điều tra sự cố ảnh. Không rollback bằng reset/reseed, hạ cờ cookie, đổi delivery type hoặc xóa index. Sau rollback kiểm readiness, login/CSRF, truy cập ảnh và mail; chỉ mở lại ingress/auto-deploy khi đạt smoke.
