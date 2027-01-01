# Import cURL & HAR

The [Scripts module](./script-generator) can create scripts from requests recorded by your browser, so you do not have to type every URL, header, and body. Open the script and click **Import HAR or cURL**. If the script already has content, the imported steps are added at the end. For a new script from a recording, open its channel and click **BP from HAR**.

| Source | Suited to | Tokens & ids linked automatically |
|--------|-----------|-----------------------------------|
| **HAR** | A complete flow, from login to finish | Yes |
| **cURL** | Adding one or a few APIs | No, because cURL does not include responses |

Recordings are processed in the browser and are not sent to the dashboard server.

## Recording a HAR

1. Open DevTools (F12) → the **Network** tab, check **Preserve log**, and clear the list.
2. Go through the business flow, starting from the login. Wait briefly before each click: a pause of at least 1 second separates transactions.
3. Export with the download button in the Network toolbar.

::: warning
By default Chrome exports a "sanitized" HAR, without the `Authorization` and `Cookie` headers. Enable **Settings → Preferences → Network → Allow to generate HAR with sensitive data**, then choose the export **with sensitive data**. That file contains tokens and passwords: do not commit or share it.
:::

## Copying cURL

Right-click a request in the Network tab → **Copy → Copy as cURL (cmd)** or **(bash)**. Both can be pasted, including several commands at once. The PowerShell format is not supported.

## What Happens Automatically

- Images, CSS, JS, and preflight requests are dropped. Other sites (e.g. analytics) and failed requests are left unchecked.
- Requests are grouped into transactions based on pauses, and the pauses become think time (30 seconds at most).
- **Dynamic values** from JSON responses or headers, such as tokens and ids, become `extract` + `session.xxx`, equivalent to correlation in VuGen. Review the list before importing, and uncheck values that are equal only by coincidence.
- Status codes other than 200 (e.g. 201) go into `expectedStatus`. Redirects are merged because k6 follows them itself.
- Headers created by the browser (`User-Agent`, `Cookie`, `Origin`, `sec-*`, …) are dropped. k6 handles cookies as long as the login was recorded too.

## After Importing

1. Click **Save**. For a new channel, `parameter.config.js` is created automatically with the `BASE_URL` from the recording.
2. Replace the secrets listed in the warning, e.g. passwords, with [CSV data](./variable-sources).
3. Add `expectBody` to APIs that answer 200 even when they fail; see the [Scripting Reference](./reference).
4. Click **Test** before the load test.

## What You Have to Do Manually

- Values from HTML (e.g. hidden inputs): test the script, then select the value in the response to create an extract.
- Values from cookies (e.g. `XSRF-TOKEN`).
- Values computed in the browser: signatures, encryption, timestamps.
- Uploaded files: their content is not recorded. The other fields of the form are imported; add the file in the **Body** tab of the request, under [Form with files](./script-generator#uploading-files).
- Servers that check the `Origin` or `Referer` header: add the header again.
