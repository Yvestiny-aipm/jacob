# Jacob

盆底肌训练提醒 PWA，没有自己的服务器，训练和打卡数据只存在本机浏览器里。

内容整理自公开资料和个人经验，不构成医疗建议，有不适请咨询医生。

当前版本是 v5.8。添加到主屏幕后的名称是 Jacob。静态资源缓存为 v19。

## 在本地运行

需要 Python 3。在仓库根目录执行：

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

然后用浏览器打开 http://127.0.0.1:8000/ 。

这是静态页面应用，不需要安装 Node，也不需要数据库。第一次打开后可以按浏览器提示添加到主屏幕。数据保存在本机（localStorage），清站点数据会丢失打卡记录。可在设置页导出或导入 JSON 备份。

## 打上传包

把应用文件打成 zip（不含 `tools/`、本说明、点文件），在仓库根目录执行：

```bash
python3 tools/pack-upload-zip.py -o ../Jacob-开发-上传包.zip
```

脚本会列出文件数和 sha256。请把输出写到仓库外面，避免把 zip 提交进 git（`.gitignore` 已忽略 `*.zip`）。

## 目录结构

```
├── index.html              # 入口
├── manifest.webmanifest    # PWA 清单
├── sw.js                   # Service Worker（离线缓存）
├── robots.txt
├── _headers                # 静态托管用的缓存头
├── css/                    # 样式
├── js/                     # 应用逻辑与正文数据
├── assets/                 # 字体、图标、正文插图
│   ├── fonts/
│   ├── icons/
│   └── original/
└── tools/
    └── pack-upload-zip.py  # 打包上传 zip
```

`js/content-data.js` 是已经编好的正文数据，本地预览和打包都不需要再生成一遍。

## 说明

- 本仓库只包含应用源码和本地运行、打包用的脚本。
- 请不要把密钥、token、账号信息或上传包 zip 提交进来。
