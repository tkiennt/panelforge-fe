import React from 'react';
import { useReducedMotion } from 'motion/react';
import { InView } from '@/shared/ui/motion/in-view';
import { AnimatedGroup } from '@/shared/ui/motion/animated-group';

const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0 },
};

/** Khối hiện nhẹ khi cuộn tới, chỉ một lần. */
export const Reveal: React.FC<{ children: React.ReactNode; delay?: number }> = ({
  children,
  delay = 0,
}) => {
  const reducedMotion = useReducedMotion();
  if (reducedMotion) return <div>{children}</div>;
  return (
    <InView
      once
      variants={fadeUp}
      viewOptions={{ once: true, margin: '0px 0px -60px 0px' }}
      transition={{ duration: 0.35, ease: 'easeOut', delay }}
    >
      {children}
    </InView>
  );
};

/** Lưới có các ô hiện lần lượt (stagger ngắn để không chậm trang). */
export const RevealGrid: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className,
}) => {
  const reducedMotion = useReducedMotion();
  if (reducedMotion) return <div className={className}>{children}</div>;
  return (
    <AnimatedGroup
      className={className}
      variants={{
        container: { visible: { transition: { staggerChildren: 0.03 } } },
        item: {
          hidden: { opacity: 0, y: 10 },
          visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
        },
      }}
    >
      {children}
    </AnimatedGroup>
  );
};
