"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";

gsap.registerPlugin(useGSAP);

export type WheelPhoto = { src: string; alt: string };

export type PhotoWheelProps<T = WheelPhoto> = {
  items: T[];
  /** How far the cards travel along the curve per scroll: 1 moves them about as far as the page would have moved. */
  speed?: number;
  /** How fast the wheel turns on its own, as a share of the screen's width per second, in percent. 0 stops it. */
  drift?: number;
  /** Optional custom renderer for each square frame on the orbital wheel. */
  renderItem?: (item: T, index: number, isFirstCopy: boolean) => ReactNode;
  /** Optional click handler when a card on the wheel is selected. */
  onSelectItem?: (item: T, index: number) => void;
  /** Optional stage height utility class (defaults to "h-svh"). */
  heightClassName?: string;
  /** Show subtle wheel nudge buttons for click/keyboard navigation alongside scroll & swipe. */
  showControls?: boolean;
  /** What sits over the screen, like a heading at the top. The cards climb beside it on the right. */
  children?: ReactNode;
  className?: string;
};

type Ring = { show: string; size: number; radius: number; x: number; count: number; pad: number };
const RINGS: Ring[] = [
  // Phones: big cards on a wide, flat wheel centred under the text
  { show: "block sm:hidden", size: 48, radius: 155, x: 50, count: 18, pad: 12 },
  // Tablets: tighter wheel, low point a third of the way across
  { show: "hidden sm:block lg:hidden", size: 30, radius: 124, x: 32, count: 24, pad: 10 },
  // Desktops: strip dips on the left and climbs steeply on the right
  { show: "hidden lg:block", size: 22.5, radius: 108, x: 22, count: 27, pad: 8 },
];

const SPIN = 55;

export function PhotoWheel<T = WheelPhoto>({
  items,
  speed = 1,
  drift = 4,
  renderItem,
  onSelectItem,
  heightClassName = "h-svh",
  showControls = false,
  children,
  className = "",
}: PhotoWheelProps<T>) {
  const section = useRef<HTMLElement>(null);
  const settings = useRef({ speed, drift });
  const pushRef = useRef<(px: number) => void>(() => {});

  useEffect(() => {
    settings.current = { speed, drift };
  }, [speed, drift]);

  useGSAP(
    () => {
      const box = section.current;
      if (!box) return;
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const wheels = gsap.utils.toArray<HTMLElement>("[data-wheel]", box).map((el) => ({
        set: gsap.quickSetter(el, "rotation", "deg"),
        radius: Number(el.dataset.radius),
      }));

      const travel = { now: 0, goal: 0 };
      const intro = { deg: reduced ? 0 : -SPIN };
      const render = () => {
        const W = box.clientWidth || 1;
        wheels.forEach((w) =>
          w.set(intro.deg + (travel.now / ((w.radius / 100) * W)) * (180 / Math.PI))
        );
      };

      let way = 1;
      let hovered = 0;
      let drifting = false;
      let visible = true;
      let pace = 0;

      let running = false;
      let then = 0;
      const tick = () => {
        const now = performance.now();
        const dt = Math.min(0.05, (now - then) / 1000);
        then = now;
        const want =
          drifting && !hovered && !reduced
            ? (way * settings.current.drift * box.clientWidth) / 100
            : 0;
        pace += (want - pace) * (1 - Math.exp(-dt * 2.2));
        travel.goal += pace * dt;
        travel.now += (travel.goal - travel.now) * (1 - Math.exp(-dt * 5));
        if (
          !visible ||
          (want === 0 && Math.abs(pace) < 0.1 && Math.abs(travel.goal - travel.now) < 0.05)
        ) {
          if (want === 0) pace = 0;
          travel.now = travel.goal;
          gsap.ticker.remove(tick);
          running = false;
        }
        render();
      };
      const wake = () => {
        if (running || !visible) return;
        running = true;
        then = performance.now();
        gsap.ticker.add(tick);
      };
      const push = (px: number) => {
        if (px !== 0) way = Math.sign(px);
        travel.goal += px * settings.current.speed;
        if (reduced) {
          travel.now = travel.goal;
          render();
          return;
        }
        wake();
      };
      pushRef.current = push;

      render();
      if (!reduced) {
        gsap.to(intro, { deg: 0, duration: 2.2, ease: "power4.out", onUpdate: render });
        gsap.delayedCall(1.2, () => {
          drifting = true;
          wake();
        });
        gsap.utils.toArray<HTMLElement>("[data-frame]", box).forEach((frame) => {
          const angle = Number(frame.dataset.angle);
          const step = Number(frame.dataset.step);
          const order = Math.min(Math.max((30 - angle) / step, 0), 10);
          const delay = 0.12 + order * 0.07;
          gsap.fromTo(
            frame,
            { scale: 0.65, opacity: 0 },
            { scale: 1, opacity: 1, duration: 1.5, ease: "power4.out", delay }
          );
          if (frame.firstElementChild) {
            gsap.fromTo(
              frame.firstElementChild,
              { scale: 1.25 },
              { scale: 1, duration: 2.0, ease: "power4.out", delay }
            );
          }
        });
      }

      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? box.clientHeight : 1;
        push((e.deltaY + e.deltaX) * unit);
      };
      let lastX = 0;
      let lastY = 0;
      const onTouchStart = (e: TouchEvent) => {
        lastX = e.touches[0].clientX;
        lastY = e.touches[0].clientY;
      };
      const onTouchMove = (e: TouchEvent) => {
        const t = e.touches[0];
        push(lastY - t.clientY + (lastX - t.clientX));
        lastX = t.clientX;
        lastY = t.clientY;
      };

      const frames = gsap.utils.toArray<HTMLElement>("[data-frame]", box);
      const enter = () => {
        hovered++;
        wake();
      };
      const leave = () => {
        hovered = Math.max(0, hovered - 1);
        wake();
      };
      frames.forEach((f) => {
        f.addEventListener("pointerenter", enter);
        f.addEventListener("pointerleave", leave);
      });

      const io = new IntersectionObserver(([e]) => {
        visible = e.isIntersecting;
        if (visible) wake();
      });
      io.observe(box);
      const ro = new ResizeObserver(render);
      ro.observe(box);
      box.addEventListener("wheel", onWheel, { passive: false });
      box.addEventListener("touchstart", onTouchStart, { passive: true });
      box.addEventListener("touchmove", onTouchMove, { passive: true });

      return () => {
        gsap.ticker.remove(tick);
        io.disconnect();
        ro.disconnect();
        frames.forEach((f) => {
          f.removeEventListener("pointerenter", enter);
          f.removeEventListener("pointerleave", leave);
        });
        box.removeEventListener("wheel", onWheel);
        box.removeEventListener("touchstart", onTouchStart);
        box.removeEventListener("touchmove", onTouchMove);
      };
    },
    { scope: section, dependencies: [items.length], revertOnUpdate: true }
  );

  if (items.length === 0) return null;

  return (
    <section
      ref={section}
      className={`relative ${heightClassName} touch-none overflow-hidden [container-type:inline-size] ${className}`}
    >
      {children}

      {showControls && (
        <div className="pointer-events-auto absolute right-5 top-5 z-20 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => pushRef.current(-240)}
            aria-label="Rotate wheel backward"
            className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-black/50 text-white/80 backdrop-blur-sm hover:border-white/35 hover:text-white transition-colors cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => pushRef.current(240)}
            aria-label="Rotate wheel forward"
            className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-black/50 text-white/80 backdrop-blur-sm hover:border-white/35 hover:text-white transition-colors cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {RINGS.map((ring) => {
        const step = 360 / ring.count;
        return (
          <div key={ring.show} className={`pointer-events-none absolute inset-0 ${ring.show}`}>
            <div
              data-wheel
              data-radius={ring.radius}
              className="absolute"
              style={{
                left: `${ring.x}cqw`,
                bottom: `calc(${ring.pad}% + ${ring.size / 2 + ring.radius}cqw)`,
              }}
            >
              {Array.from({ length: ring.count }, (_, i) => {
                let k = i % items.length;
                if (i === ring.count - 1 && k === 0 && items.length > 2) {
                  k = Math.floor(items.length / 2);
                }
                const it = items[k];
                const first = i < items.length;
                const angle = -(((i * step + 180) % 360) - 180);

                return (
                  <div
                    key={i}
                    className="absolute top-0 left-0 aspect-square origin-top-left"
                    style={{
                      width: `${ring.size}cqw`,
                      transform: `rotate(${(-i * step).toFixed(3)}deg) translateY(${ring.radius}cqw) translate(-50%, -50%)`,
                    }}
                  >
                    <div
                      data-frame
                      data-angle={angle.toFixed(2)}
                      data-step={step.toFixed(3)}
                      onClick={() => onSelectItem?.(it, k)}
                      onKeyDown={(e) => {
                        if (onSelectItem && (e.key === "Enter" || e.key === " ")) {
                          e.preventDefault();
                          onSelectItem(it, k);
                        }
                      }}
                      role={onSelectItem ? "button" : undefined}
                      tabIndex={onSelectItem && first ? 0 : undefined}
                      className={`pointer-events-auto size-full overflow-hidden bg-white/5 ${
                        onSelectItem
                          ? "cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70"
                          : ""
                      }`}
                    >
                      {renderItem ? (
                        renderItem(it, k, first)
                      ) : (
                        <img
                          src={(it as unknown as WheelPhoto).src}
                          alt={first ? (it as unknown as WheelPhoto).alt : ""}
                          aria-hidden={first ? undefined : true}
                          decoding="async"
                          className="size-full object-cover"
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </section>
  );
}

export default PhotoWheel;
