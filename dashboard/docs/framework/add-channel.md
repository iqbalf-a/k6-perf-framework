# Add a channel

In the dashboard: click **+** in the **Scripts** module, enter the name of the new channel and its first BP, then click **Save**. The folder is created for you; set its address by clicking the channel name. The manual way is described below.

## 1. Create the project folder

```
workspace/scripts/ProjectName/
└── parameter.config.js   ← copy from workspace/scripts/_template/parameter.config.js
```

## 2. Fill in parameter.config.js

```js
export const parameter = {
    BASE_URL : 'https://your-server.com',
    CHANNEL  : 'ProjectName',   // group label in Grafana
};
```

`CHANNEL` is optional. When it is not set, the group tag is `'default'`.

## 3. Create a scenario file

Build it in the **Scenarios** module and click **Save**. Manually: copy `workspace/scenarios/scenario_template.js` → `workspace/scenarios/scenario_projectname.js`, then register the BPs:

```js
import { BPxxx_Name } from '../scripts/ProjectName/BPxxx_Name/BPxxx_Name.js';

const bpList = [
    { name: 'BPxxx', users: 5, fn: BPxxx_Name, thinkTime: 1 },
];
```

## 4. Run it

```bat
k6perf run -Mode loadtest -Scenario scenario_projectname
```

## Using CHANNEL

`CHANNEL` becomes the `group` tag on every metric, in the form `::ProjectName`. In Grafana, the **Group** variable filters metrics per project.

```js
// parameter.config.js with CHANNEL
export const parameter = {
    BASE_URL : 'https://server-a.com',
    CHANNEL  : 'ProjectA',
};

// The tag that is sent: group = "::ProjectA"
```
