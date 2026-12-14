import { ScrollProgress, SmoothScrollProvider } from '../../shared/motion/index.js';

export default function PublicScrollEffects() {
  return (
    <SmoothScrollProvider enabled>
      <ScrollProgress />
    </SmoothScrollProvider>
  );
}
