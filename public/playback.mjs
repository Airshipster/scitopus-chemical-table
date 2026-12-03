export function createPlayback(audio, {startTimeout: startTimeout = 3e3, now: now = () => performance.now(), setTimer: setTimer = setTimeout, clearTimer: clearTimer = clearTimeout, onChange: onChange = () => {}} = {}) {
    let attempt = null;
    function stop() {
        if (attempt) clearTimer(attempt.timer);
        attempt = null;
        audio.pause();
        audio.currentTime = 0;
        onChange();
    }
    function started() {
        if (!attempt || !attempt.started && now() > attempt.deadline) {
            stop();
            return;
        }
        attempt.started = true;
        clearTimer(attempt.timer);
        onChange();
    }
    function play() {
        stop();
        const current = {
            deadline: now() + startTimeout,
            started: false,
            timer: null
        };
        attempt = current;
        current.timer = setTimer(() => {
            if (attempt === current && !current.started) stop();
        }, startTimeout);
        try {
            Promise.resolve(audio.play()).then(() => {
                if (attempt === current && !current.started) started();
            }, () => {
                if (attempt === current) stop();
            });
        } catch {
            if (attempt === current) stop();
        }
    }
    audio.addEventListener("playing", started);
    for (const event of [ "pause", "ended", "error" ]) audio.addEventListener(event, onChange);
    return {
        play: play,
        stop: stop
    };
}