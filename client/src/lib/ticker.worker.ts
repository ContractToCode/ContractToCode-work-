// Browsers slow a hidden tab's timers to once a minute; a worker's keep time, so calls still ring.
setInterval(() => postMessage(0), 5_000);
