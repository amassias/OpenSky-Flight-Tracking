import { lazy, type ComponentType } from "react";

/**
 * Like `lazy`, but once `preload` has resolved the component renders directly. `lazy` shows its
 * fallback on the first render even when the module is already there, and React holds a fallback
 * for a few hundred milliseconds.
 */
export function preloadable<P extends object>(load: () => Promise<ComponentType<P>>): [ComponentType<P>, () => Promise<unknown>] {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  const preload = () => pending ??= load().then(component => (loaded = component), error => { pending = null; throw error; });
  const Lazy = lazy(() => preload().then(component => ({ default: component })));
  function Preloadable(props: P) {
    const Component = (loaded ?? Lazy) as ComponentType<P>;
    return <Component {...props} />;
  }
  return [Preloadable, preload];
}
