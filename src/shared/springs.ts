/** Springs shared by every moving surface, so panels, sheets and the dock feel like one material. */
export const PANEL_SPRING = { type: "spring", stiffness: 320, damping: 34 } as const;
export const SHEET_SPRING = { type: "spring", stiffness: 300, damping: 34 } as const;
export const POPOVER_SPRING = { type: "spring", stiffness: 420, damping: 36 } as const;
export const THUMB_SPRING = { type: "spring", stiffness: 500, damping: 40 } as const;
export const LEAVE = { duration: 0.14, ease: "easeIn" } as const;
