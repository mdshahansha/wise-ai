import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useLocation, useOutlet } from 'react-router-dom';

const EASE = [0.16, 1, 0.3, 1] as const;

/**
 * Depth transition between screens: the old screen recedes, the new one rises.
 * With reduced motion it becomes a short opacity fade.
 * The outlet is captured per render, so the leaving screen keeps its own content while it fades.
 */
export function RouteTransition() {
  const { pathname } = useLocation();
  const outlet = useOutlet();
  const reduce = useReducedMotion();

  const variants = reduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : {
        initial: { opacity: 0, y: 10, scale: 0.995 },
        animate: { opacity: 1, y: 0, scale: 1 },
        exit: { opacity: 0, scale: 0.98 },
      };

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={pathname}
        className="route"
        variants={variants}
        initial="initial"
        animate="animate"
        exit="exit"
        transition={{ duration: reduce ? 0.12 : 0.22, ease: EASE }}
      >
        {outlet}
      </motion.div>
    </AnimatePresence>
  );
}
