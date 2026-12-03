# Security Policy

## 支持的版本

| 版本 | 支持状态 |
|------|----------|
| v0.1.x (latest) | ✅ Active |
| < v0.1 | ❌ End of life |

## 报告漏洞

如果你发现安全漏洞,**请不要在 public Issues 报告**。

请用 GitHub 的
[private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidelines/reporting-and-writing-information-about-security-vulnerabilities/privately-reporting-a-security-vulnerability)
私下报告 —— 仓库 Security 页有 "Report a vulnerability" 按钮, 走这条通道只有维护者看得见。

若按钮不可用 (私有报告没开), 请用 GitHub 账号私信维护者 (@phoenix7956), 不要开 public issue。

我们会:
1. 24 小时内确认收到
2. 评估严重程度
3. 修复 + 发 CVE (如果需要)
4. 致谢报告者(可选)

## 安全实践

我们遵循:
- [OWASP Top 10](https://owasp.org/www-project-top-ten/)
- 最小权限原则
- 依赖审计 (`pnpm audit` + `pip-audit`)
- 不在代码中硬编码 secrets

## 已知安全问题

无。
