"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";

interface SwishLogoProps {
  className?: string;
}

/**
 * SwishWMS "Dynamic S-Box" brand mark:
 * Isometric shipping box with packing tape wrapped by a sweeping fulfillment arrow.
 * Uses an SVG mask so the orbital arrow cleanly crosses in front of the box on any background.
 */
export function SwishLogo({ className }: SwishLogoProps) {
  const maskId = useId();

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={cn("h-6 w-6", className)}
    >
      <defs>
        <mask id={maskId}>
          <rect x="0" y="0" width="64" height="64" fill="white" />
          {/* Cutout where the sweeping arrow crosses in front of the box */}
          <path
            d="M 10 38 C 6 47, 23 50, 48 33 L 52 30"
            stroke="black"
            strokeWidth="9.5"
            strokeLinecap="round"
            fill="none"
          />
          <polygon points="46,23 61,23 55,37" fill="black" stroke="black" strokeWidth="3.5" strokeLinejoin="round" />
        </mask>
      </defs>

      {/* Isometric shipping box (masked behind the front sweep of the arrow) */}
      <g mask={`url(#${maskId})`}>
        {/* Subtle shading on right face for 3D depth */}
        <polygon
          points="32,29 50,19 50,41 32,51"
          fill="currentColor"
          fillOpacity="0.18"
        />
        {/* Subtle highlight on top face */}
        <polygon
          points="32,9 50,19 32,29 14,19"
          fill="currentColor"
          fillOpacity="0.06"
        />

        {/* Packing tape across top face + fold-down flap on front-left */}
        <polygon
          points="39.5,13.2 44.5,16 26.5,26 21.5,23.2"
          fill="currentColor"
          fillOpacity="0.28"
        />
        <polygon
          points="21.5,23.2 26.5,26 26.5,33 21.5,30.2"
          fill="currentColor"
          fillOpacity="0.28"
        />
        <path
          d="M 39.5 13.2 L 21.5 23.2 L 21.5 30.2 L 26.5 33 L 26.5 26 L 44.5 16"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Box outer silhouette + inner vertical & top edges */}
        <polygon
          points="32,9 50,19 50,41 32,51 14,41 14,19"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinejoin="round"
        />
        <path
          d="M 14 19 L 32 29 L 50 19 M 32 29 L 32 51"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>

      {/* Dynamic sweeping fulfillment arrow */}
      <path
        d="M 13.5 31.5 C 5.5 36.5, 5.5 45.5, 17 46.8 C 28.5 48, 40 41.5, 50.5 32.5 L 52.5 36 L 59.5 24 L 46 25.5 L 48.2 28.8 C 38.5 36.8, 27.5 42.2, 18.2 41.4 C 11.2 40.8, 10.5 35.8, 13.5 31.5 Z"
        fill="currentColor"
      />
    </svg>
  );
}
