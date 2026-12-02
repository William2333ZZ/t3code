# 单仓 GitHub Issue / PR 任务绑定

使用目标项目的 webhook 型 scheduled task，而非 workflow 或新的接收器。`projectId` 指向目标项目；`threadMode: "new_thread"` 让每次匹配的投递启动新线程。目标由任务配置决定，不从 GitHub payload 推断。入口使用该任务返回的 `task.webhook.path`（含私密 token），不要写入日志或文档。

在任务的 `schedule` 中设置 `type: "webhook"`，并按下表配置。首次保存签名设置需要通过私密输入提供共享密钥；测试夹具中的字符串不能用于部署。

| 设置                    | 值                                                                                                 |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| `signature`             | header `x-hub-signature-256`、encoding `hex`、prefix `sha256=`；HMAC-SHA256 的输入是原始请求体字节 |
| `filters[0]`            | `headers.x-github-event`，`in`：`issues`、`pull_request`                                           |
| `filters[1]`            | `body.action`，`in`：`opened`、`reopened`                                                          |
| `filters[2]`            | `body.repository.full_name`，`equals`：`LanShanPi/kn_store`（区分大小写）                          |
| `filters[3]`            | `headers.x-github-delivery`，`exists`                                                              |
| `dedupe.replayKey`      | `{{headers.x-github-delivery}}`；不设置 coalesce key                                               |
| `maxDeliveryAgeMinutes` | `30`（限制 relay 积压时间，不是 GitHub 事件时间）                                                  |

所有过滤条件必须同时满足。匹配后可用 `{{headers.x-github-event}}` 和 `{{body.repository.full_name}}` 填充任务提示词。直接投递使用 GitHub 的非空 delivery ID，重放键按任务保留七天；它不是按 Issue/PR 编号永久去重。GitHub 签名覆盖请求体，不覆盖事件名或 delivery ID 请求头。

**离线验收：** 在已安装依赖的仓库根目录运行 `./node_modules/.bin/vp test run apps/server/src/scheduledTasks/ScheduledTaskService.webhook.test.ts apps/server/src/scheduledTasks/webhookRoute.test.ts`。服务测试直接调用 `triggerWebhook`，使用内存 SQLite 和测试签名；线程启动由队列记录。路由测试单独检查 HTTP 映射，不监听端口。

| 输入                               | `x-t3-hook-outcome` / HTTP | 线程启动                                        |
| ---------------------------------- | -------------------------- | ----------------------------------------------- |
| 签名正确、同仓且匹配的 Issue 或 PR | `accepted` / 202           | 每个新 delivery 一次，携带目标任务 ID 和项目 ID |
| 重投同一 delivery                  | `duplicate` / 202          | 不新增                                          |
| 签名正确、仓库不匹配               | `filtered` / 202           | 不新增（不是未知 hook 的 404）                  |
| 错误密钥生成的签名                 | `rejected_signature` / 401 | 不新增                                          |

因此不能仅凭 202 判断任务已启动。这里未创建 GitHub webhook，未验证公网、relay 转发、真实线程执行或模型输出。
