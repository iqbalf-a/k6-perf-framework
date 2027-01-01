# Scripts module

The list on the left contains the channels and their scripts, one row per script. Click the arrow in front of a script to see its CSV files. On disk, every script has its own folder in `workspace/scripts/<channel>/`. Click **+** for a new script. Each file opens in its own tab, and a dot means there are unsaved changes.

You can work on the same script in two views:

| View | Content |
|------|---------|
| **Tree** | BP → transactions → APIs, like JMeter. Select a step and edit its fields on the right |
| **Code** | The JavaScript code itself |

Both change the same file, so you can switch at any time. A change in the Tree only replaces the part you changed; comments and other code stay as they are.

## Deleting a script

Point at a script, CSV data, another file, or a channel in the list on the left, then click the trash icon at the end of its row. On the selected row the icon is always visible. Scenarios are deleted the same way in the **Scenarios** module.

- Deleting a script moves its entire BP folder, including its CSV data and other files. Deleting a channel moves every script in it.
- Before deleting, the dashboard lists the scenarios and other scripts that still use it.
- You can bring back what you just deleted with **Restore**, or at any time through **Recently deleted** below the list.

Deleted files are kept in `.studio/trash`. To remove them for good, delete the content of that folder in File Explorer. Files deleted in File Explorer do not appear in **Recently deleted**.

## Steps in the tree

| Step | Code | Fields |
|------|------|--------|
| **Transaction** | `transaction()` | Name, and a table with the method, URL, and status of every API inside it |
| **API** | `api()` | Method, URL, status, headers, body, extract, expected response content, timeout |
| **Think time** | `think()` / `sleep()` | Fixed or random, in seconds |
| **Auto header** | `addAutoHeader()` | Sent with every following API |
| **One-time header** | `addHeader()` | Sent with the next API only. Choose it under **Applies to**. See [the difference](./auth#addautoheader-and-addheader) |
| **Parallel** | `batch()` | The APIs inside it are sent at the same time |
| **If** | `if` | Value, comparison, and the value to compare with |
| **Loop** | `for` / `while` | Number of times, optionally random or while a condition is true |
| **Random** | `oneOf()` | Options with a share in percent |
| **Code** | anything else | Free-form JavaScript |

The lines on the left connect requests to their transaction. The button next to the **Transactions and requests** heading collapses or expands all transactions at once. After a test, transactions with problems show the number of failed requests, even when collapsed.

## If, loop, and random

Open **More steps** above the step list, which also holds **Header**, **Parallel**, and **Code**. If, loop, and random steps can be added **after the selected step**, empty, or **around the selected step**, which moves that step inside. Move other steps in and out with Alt+↑ and Alt+↓.

**If** runs its steps only when a condition is true, for example when `${session.status}` **equals** `PAID`. Numbers are compared as numbers. Choose **Write as JavaScript** for conditions with `&&` or `||`. `if … else` appears as **Code**; to get the same result, add a second **If** with the opposite condition.

**Loop** repeats its steps.

- Fill in **Up to** for a random number of times, for example 2 to 5 pages.
- Check **Only continue while a condition is true** to wait for something, for example while `${session.status}` does not equal `DONE`. Put the status request and a think time inside, and set the most times it may try.
- The number of the current round is `${i}`, for example `/orders?page=${i}`. A loop inside another loop uses `${j}`.

**Random** picks one of its options each time. With shares of 70% and 20%, nothing runs in the remaining 10%. Shares above 100% in total are used as a ratio. Options can be named, for example **Pay by card**.

After a test, **Not run** marks an If, Loop, or option whose requests were not sent in that iteration.


## Entering values

- A field is written to the code when you press Enter or leave it (Body: Ctrl+Enter). Esc restores the previous value.
- Write dynamic values as `${session.name}` for extracted values, or `${data.name}` for [parameters and CSV columns](./variable-sources).
- **Body** holds an object or JSON, without `${ }`: `{ id: session.orderId, qty: 2 }`.
- Click **{ }** in a URL, header value, or Body field to choose a value without writing code: dates, unique numbers, random numbers or text, UUIDs, extracted values, CSV columns, and parameters. A sample is shown right away, and the import is added for you. In Body, place the cursor in the value you want to replace first.
- The BP name, CSV data, and the **Once per VU** section (`init`) are set in the top row.

## Uploading files

To send a file such as a photo or a PDF, select the request, open **Body**, and choose how it is sent:

- **Form with files** works like an upload form in the browser. Add the text fields and the files, and give each one the field name the API expects.
- **File only** sends nothing but the content of one file, for example to an upload address from a storage service.

Under **Add file** or **Choose a file**, pick a file that is already in the folder of the script, or **From this computer…** to add one (50 MB at most). The file is stored next to the script and listed under it on the left, where you can view, download, replace, and delete it. **Copy to new script** takes the files along.

Every VU keeps its own copy of the file in memory, so use small files for tests with many VUs. For the code, see [Sending files](./reference#sending-files).

## Parameters

The **Parameters** tab above the step list contains every value used by the script, grouped by origin:

- **Declared**: time, text, CSV, random number, VU number, and more. Read with `data.name`.
- **From responses**: extracted values, with the request they come from. Read with `session.name`.
- **From channel**: the content of `parameter.config.js`. Read with `parameter.name`.

Click **Add parameter**, choose a type, and fill it in. A sample value is shown right away. Time can use your own format, for example `uniqHHMMSS` becomes `uniq070957`.

- After the script is tested, the **Value in test** column shows the value used in that iteration.
- **Used** shows how many times the value is read. Click the row to see in which steps.
- Renaming a parameter renames every use of it in the script.
- In the **{ }** picker, check **Save as parameter** to use the same value in several requests.

Types and rules are listed in [BP parameters](./variable-sources#bp-parameters).

## Disabling steps

The **Disable** button at the top right of the fields (or Ctrl+/) skips a step without deleting it. Click the same button to enable it again, exactly as it was. In the file, the step becomes a comment marked `//~` and `//|`, so you can also enable it by removing the markers:

```js
//~ transaction('BP001_03_Print', () => {
//|     api({ url: '/api/print' });
//| });
```

Later steps that use a value extracted by a disabled step get an empty value.

## Testing a script

The **Test** button saves your changes, then runs the script with one VU. The arrow next to it opens the test settings:

| Setting | Function |
|---------|----------|
| **Number of iterations** | 1 to 20 |
| **Data row** | The CSV row to use. If the row changes every iteration, the test starts from this row |
| **Delay between iterations** | In seconds, before the next iteration starts |
| **Skip think time** | `think()` and `sleep()` do not wait, so the test finishes quickly |
| **Continue on failure** | Failed requests are still recorded, but the following steps run anyway |

These settings only apply to the script test, not to tests in a scenario. After a test:

- Every step shows its status and duration, and the request and response content is in the bottom panel.
- With more than one iteration, choose the iteration to view at the top right of the bottom panel. The **Once per VU** section only runs in the first iteration, unless it fails.
- The **Variables** tab shows the content of `session` after the selected request, what set each value, and the content of the CSV row.
- Click a value in a JSON response or header to turn it into an **extract**. For HTML or text responses, select the value with the mouse and click **Create extract from selection**.
- Every extract shows the value it got in the test, or a notice when it was not found.
- XML responses are formatted. HTML responses can be viewed as a **Page**; JavaScript in it is not executed.
- The **Transactions** tab summarizes all iterations: the number passed and failed, and the fastest, average, and slowest time.
- The **Issues** tab contains errors and warnings from k6.

## Searching all scripts

Press **Ctrl+K** and type a URL, variable name, or piece of code. Matching lines in every script and `parameter.config.js` are listed, and opening one takes you straight to that line.

## Writing code

The **Code** view opens at the step selected in the Tree, and vice versa.

| Key | Function |
|-----|----------|
| Ctrl+Space | Show suggestions. They also appear while you type, including the content of `session.`, `data.`, and `parameter.` |
| Enter / Tab | Accept a suggestion. Framework imports are added for you |
| Ctrl+F / Ctrl+H | Find / find and replace. F3 and Shift+F3 move between matches |
| Ctrl+/ | Comment out, or uncomment |
| Shift+Alt+F | Format indentation, same as the **Format** button. Only spaces at the start and end of lines change |

Click **Functions** above the code to see every framework function with an example. **Insert at cursor** puts it at the last cursor position.

## All transactions

**All transactions** at the bottom left shows the transactions of every script in one table. Click a row to open its step. Transactions whose name is also used in another script are flagged, because their figures are merged when both run in the same scenario.

## CSV data

Click the arrow in front of a script and choose its CSV or `.dat` file, or click **Open CSV data** in the BP settings. You can type, paste from Excel, or load another file. Columns that the script uses but the CSV lacks are flagged, and so is a row count below the number of VUs in a scenario.

How each VU selects its rows is set in the BP settings, under **Use CSV data**: **Select next row**, **Update value on**, and **When out of rows**. Their meaning is explained in [CSV row rules](./variable-sources#csv-row-rules).

## Channels

Click a channel name to edit `parameter.config.js`: the base URL (`BASE_URL`), the `CHANNEL` label, the request timeout (`TIMEOUT`), and other values shared through `parameter.NAME`. **Test connection** tries the address from the computer running the dashboard.

## Keyboard in the tree

| Key | Function |
|-----|----------|
| ↑ ↓ ← → | Move, expand, and collapse branches |
| Alt+↑ / Alt+↓ | Move a step, including into and out of transactions, Ifs, Loops, and Random options |
| Ctrl+/ | Disable or enable a step |
| Delete | Delete a step |
| Ctrl+S | Save |

## Saving

**Save** writes to `workspace/scripts/<channel>/<bp>/<bp>.js`. `parameter.config.js` and a sample CSV file are created when they do not exist, and never overwritten. If the script file changed outside the dashboard, you are asked first and the old content is kept as `.js.bak`.

::: info
Without sign-in, scripts, CSV data, and parameters can only be opened and saved from the computer running the dashboard, through `http://localhost`.
:::
