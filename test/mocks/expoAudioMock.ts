import type { AudioMode, AudioSource, AudioStatus } from 'expo-audio';

function createBaseStatus(): AudioStatus {
  return {
    id: 'mock-player',
    currentTime: 0,
    playbackState: 'idle',
    timeControlStatus: 'paused',
    reasonForWaitingToPlay: '',
    mute: false,
    duration: 0,
    playing: false,
    loop: false,
    didJustFinish: false,
    isBuffering: false,
    isLoaded: false,
    playbackRate: 1,
    shouldCorrectPitch: false,
    isLive: false,
    currentOffsetFromLive: null,
    error: null,
  };
}

type StatusListener = (status: AudioStatus) => void;

let status: AudioStatus = createBaseStatus();
let listeners = new Set<StatusListener>();
let audioMode: Partial<AudioMode> | null = null;
let audioModeError: Error | null = null;
let seekError: Error | null = null;
const calls = {
  replace: [] as string[],
  play: 0,
  pause: 0,
  seekTo: [] as number[],
};

const mockPlayer = {
  get currentStatus() {
    return status;
  },
  replace(source: AudioSource) {
    if (typeof source === 'object' && source && 'uri' in source) {
      const uri = source.uri;
      if (typeof uri === 'string') {
        calls.replace.push(uri);
      }
    }
  },
  play() {
    calls.play += 1;
    status = { ...status, playing: true };
  },
  pause() {
    calls.pause += 1;
    status = { ...status, playing: false };
  },
  seekTo(seconds: number) {
    calls.seekTo.push(seconds);
    if (seekError) {
      return Promise.reject(seekError);
    }
    status = { ...status, currentTime: seconds };
    return Promise.resolve();
  },
  addListener(eventName: string, listener: StatusListener) {
    if (eventName === 'playbackStatusUpdate') {
      listeners.add(listener);
    }
    return {
      remove: () => {
        listeners.delete(listener);
      },
    };
  },
};

export function useAudioPlayer(_source?: AudioSource | null) {
  return mockPlayer;
}

export function useAudioPlayerStatus(_player: unknown): AudioStatus {
  return status;
}

export function setAudioModeAsync(mode: Partial<AudioMode>) {
  audioMode = { ...mode };
  if (audioModeError) {
    return Promise.reject(audioModeError);
  }
  return Promise.resolve();
}

export function emitMockAudioStatus(update: Partial<AudioStatus>): void {
  status = { ...status, ...update };
  for (const listener of Array.from(listeners)) {
    listener(status);
  }
}

export function setMockAudioStatus(update: Partial<AudioStatus>): void {
  status = { ...status, ...update };
}

export function setMockAudioModeError(error: Error | null): void {
  audioModeError = error;
}

export function setMockAudioSeekError(error: Error | null): void {
  seekError = error;
}

export function getMockAudioCalls() {
  return {
    replace: [...calls.replace],
    play: calls.play,
    pause: calls.pause,
    seekTo: [...calls.seekTo],
  };
}

export function getMockAudioMode(): Partial<AudioMode> | null {
  return audioMode ? { ...audioMode } : null;
}

export function getMockAudioPlayer() {
  return mockPlayer;
}

export function resetExpoAudioMock(): void {
  status = createBaseStatus();
  listeners = new Set();
  audioMode = null;
  audioModeError = null;
  seekError = null;
  calls.replace = [];
  calls.play = 0;
  calls.pause = 0;
  calls.seekTo = [];
}
