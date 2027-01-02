// Taken from Magic UI "Number Ticker" (MIT): https://magicui.design/docs/components/number-ticker
// Source: https://github.com/magicuidesign/magicui/blob/main/apps/www/registry/magicui/number-ticker.tsx
// Changes: the spring stops closer to the target, and the final number is written exactly (before, it could
// stop 0.01 under the target, for example 38.69 for 38.70).
"use client"

import { useEffect, useRef, type ComponentPropsWithoutRef } from "react"
import { useInView, useMotionValue, useSpring } from "motion/react"

import { cn } from "@/lib/utils"

interface NumberTickerProps extends ComponentPropsWithoutRef<"span"> {
  /** The value to count to. */
  value: number
  /** The value to start counting from. */
  startValue?: number
  /** The direction to count in. */
  direction?: "up" | "down"
  /** The delay before counting. */
  delay?: number
  /** The number of decimal places to show. */
  decimalPlaces?: number
}

function formatNumber(value: number, decimalPlaces: number) {
  return Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimalPlaces,
    maximumFractionDigits: decimalPlaces,
  }).format(Number(value.toFixed(decimalPlaces)))
}

export function NumberTicker({
  value,
  startValue = 0,
  direction = "up",
  delay = 0,
  className,
  decimalPlaces = 0,
  ...props
}: NumberTickerProps) {
  const ref = useRef<HTMLSpanElement>(null)
  const initialValue = direction === "down" ? value : startValue
  const motionValue = useMotionValue(initialValue)
  const springValue = useSpring(motionValue, {
    damping: 60,
    stiffness: 100,
    // motion's default stops when the gap is < 0.01, so a 2-decimal number can stay one digit under the target.
    restDelta: 10 ** -(decimalPlaces + 2),
  })
  const isInView = useInView(ref, { once: true, margin: "0px" })

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null

    if (isInView) {
      timer = setTimeout(() => {
        motionValue.set(direction === "down" ? startValue : value)
      }, delay * 1000)
    }

    return () => {
      if (timer !== null) {
        clearTimeout(timer)
      }
    }
  }, [motionValue, isInView, delay, value, direction, startValue])

  useEffect(() => {
    const offChange = springValue.on("change", (latest) => {
      if (ref.current) {
        // The spring can stop just before the target (e.g. 22.69 for 22.70). Once the gap
        // is less than one last digit, write the target exactly.
        const target = motionValue.get()
        const close = Math.abs(target - latest) < 1.5 * 10 ** -decimalPlaces
        ref.current.textContent = formatNumber(close ? target : latest, decimalPlaces)
      }
    })
    const offDone = springValue.on("animationComplete", () => {
      if (ref.current) {
        ref.current.textContent = formatNumber(motionValue.get(), decimalPlaces)
      }
    })
    return () => {
      offChange()
      offDone()
    }
  }, [springValue, motionValue, decimalPlaces])

  return (
    <span
      ref={ref}
      className={cn(
        "inline-block tracking-wider text-ink tabular-nums",
        className
      )}
      {...props}
    >
      {formatNumber(initialValue, decimalPlaces)}
    </span>
  )
}
