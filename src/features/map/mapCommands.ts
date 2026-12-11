/** One-way commands from the panels to the map, for actions that are not part of the URL or the selection. */
export interface FrameCommand {
  /** [latitude, longitude] points that must all be visible. */
  points: Array<[number, number]>;
}

type Listener = (command: FrameCommand) => void;
const listeners = new Set<Listener>();

export function requestFrame(command: FrameCommand) {
  listeners.forEach((listener) => listener(command));
}

export function onFrameRequest(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
