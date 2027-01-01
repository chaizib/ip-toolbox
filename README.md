# IP 工具箱

纯前端静态页，零构建、零依赖。Fork 本仓库，在浏览器里接入 Cloudflare Pages 或腾讯 EdgeOne Pages 即可；之后推 `main` 自动更新。

## Cloudflare Pages

1. Cloudflare 控制台 → **Workers 和 Pages** → 创建 → **Pages** → 连接到 Git，选本仓库。
2. 生产分支 `main`；框架预设 `None`；构建命令留空；输出目录 `.`。
3. 保存并部署，得到 `项目名.pages.dev`。
4. 可选：项目 → **自定义域** 绑定自己的域名。

## 腾讯 EdgeOne Pages

1. EdgeOne 控制台 → **Pages** → 创建项目 → 从 Git 导入，选本仓库。
2. 生产分支 `main`；构建命令留空；输出目录 `.`。
3. 创建即部署，得到默认访问地址。
4. 可选：项目 → **域名管理** 绑定自己的域名。

`functions/`（CF）与 `edge-functions/`（EO）是同源代理，`edgeone.json` 是 EO 的响应头与路径重写，均已随仓库提供，无需改动。

看不懂就把本文件发给 AI，让它照上面步骤带你操作。
