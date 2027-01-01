// Runs one of several options at random, equivalent to random blocks in VuGen or the Random
// Controller in JMeter.
//
//   oneOf([
//       { percent: 70, name: 'Pay by card', run: () => { … } },   // name is optional
//       { percent: 20, run: () => { … } },
//   ]);
//
// Below 100 in total, the rest of the iterations run nothing (10% here). Above 100, the
// percentages are a ratio. Every call chooses again.
export function oneOf(options) {
    const option = choose(options, Math.random());
    if (option) option.run();
}

// Pure. at = a number from 0 up to 1.
export function choose(options, at) {
    for (const { percent, run } of options) {
        if (!(percent >= 0)) throw new Error(`oneOf: percent must be a number of 0 or more, not "${percent}".`);
        if (typeof run !== 'function') throw new Error('oneOf: every option needs run: () => { … }.');
    }
    let left = at * Math.max(100, options.reduce((sum, o) => sum + Number(o.percent), 0));
    return options.find((o) => (left -= Number(o.percent)) < 0) || null;
}
