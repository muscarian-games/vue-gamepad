import VueGamepadFactory, { CONNECTION_CHECK_MS } from '../src/gamepad';
import { DefaultOptions } from '../src/options';

const mockGamepad = {
  axes: [0, 0, 0, 0],
  buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
} as unknown as Gamepad;

let frames: FrameRequestCallback[] = [];
let pads: (Gamepad | null)[] = [];
const realRaf = window.requestAnimationFrame;
const realGetGamepads = navigator.getGamepads;
const realAddEventListener = window.addEventListener;
let listeners: [string, EventListenerOrEventListenerObject][] = [];

function runFrame() {
  const pending = frames;
  frames = [];
  pending.forEach((cb) => cb(0));
}

function create(onGamepadConnected = jest.fn()) {
  const VueGamepad = VueGamepadFactory({ ...DefaultOptions, onGamepadConnected });
  return { vuegamepad: new VueGamepad(), onGamepadConnected };
}

beforeEach(() => {
  jest.useFakeTimers();
  frames = [];
  // Chrome-style: four slots, null when empty.
  pads = [null, null, null, null];
  window.requestAnimationFrame = (cb: FrameRequestCallback) => {
    frames.push(cb);
    return frames.length;
  };
  navigator.getGamepads = () => pads as Gamepad[];
  // Record each instance's window listeners so the next test starts clean.
  listeners = [];
  window.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject) => {
    listeners.push([type, listener]);
    realAddEventListener.call(window, type, listener);
  }) as typeof window.addEventListener;
});

afterEach(() => {
  listeners.forEach(([type, listener]) => window.removeEventListener(type, listener));
  window.addEventListener = realAddEventListener;
  jest.clearAllTimers();
  jest.useRealTimers();
  window.requestAnimationFrame = realRaf;
  navigator.getGamepads = realGetGamepads;
  document.body.classList.remove(`${DefaultOptions.classPrefix}-connected`);
});

describe('polling loop', () => {
  it('schedules no frames with no gamepad, even with empty Chrome slots', () => {
    const { onGamepadConnected } = create();
    jest.advanceTimersByTime(CONNECTION_CHECK_MS * 3);
    expect(frames).toHaveLength(0);
    expect(onGamepadConnected).not.toHaveBeenCalled();
  });

  it('starts on gamepadconnected and stops when the last pad is gone', () => {
    const { vuegamepad, onGamepadConnected } = create();
    pads[0] = mockGamepad;
    window.dispatchEvent(new Event('gamepadconnected'));
    expect(onGamepadConnected).toHaveBeenCalledTimes(1);
    expect(vuegamepad.looping).toBe(true);
    runFrame();
    expect(frames).toHaveLength(1);

    pads[0] = null;
    runFrame();
    expect(frames).toHaveLength(0);
    expect(vuegamepad.looping).toBe(false);
    expect(document.body.classList.contains(`${DefaultOptions.classPrefix}-connected`)).toBe(false);
  });

  it('finds a pad whose connect event never came, and announces it once', () => {
    const { vuegamepad, onGamepadConnected } = create();
    pads[1] = mockGamepad;
    jest.advanceTimersByTime(CONNECTION_CHECK_MS);
    expect(vuegamepad.looping).toBe(true);
    window.dispatchEvent(new Event('gamepadconnected'));
    jest.advanceTimersByTime(CONNECTION_CHECK_MS * 3);
    expect(onGamepadConnected).toHaveBeenCalledTimes(1);
    expect(frames).toHaveLength(1);
  });

  it('starts at once when a pad is already exposed', () => {
    pads[0] = mockGamepad;
    const { vuegamepad } = create();
    expect(vuegamepad.looping).toBe(true);
  });
});
