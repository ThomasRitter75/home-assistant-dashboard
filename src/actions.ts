import { nothing } from "lit";
import { Directive, directive, PartType } from "lit/directive.js";
import type { ElementPart, PartInfo } from "lit/directive.js";

/** As long as Home Assistant's own hold action. */
const holdDelay = 500;
/** A finger that moves further than this scrolls; that is no hold. */
const moveTolerance = 10;
/**
 * A hold that no click ends (Android sends none after its context menu)
 * leaves the flag set. It clears itself this long after the pointer is
 * released (never while it is still down, or the release would switch), so
 * it cannot swallow a later activation by a screen reader.
 */
const heldReset = 500;

/**
 * Opens Home Assistant's own detail dialog ("more info") for an entity.
 * The event has to leave the shadow roots, so it is composed.
 */
export function openMoreInfo(node: HTMLElement, entityId: string): void {
    node.dispatchEvent(
        new CustomEvent("hass-more-info", {
            bubbles: true,
            composed: true,
            detail: { entityId },
        }),
    );
}

type Action = () => void;

/**
 * Tap and hold on one button: a tap (or Enter and Space) runs `onTap`,
 * holding it for half a second runs `onHold`. The context menu (right click,
 * the menu key, Shift+F10) and Shift+Enter or Alt+Enter run `onHold` too, so
 * mouse and keyboard reach it, also on Mac and iPad keyboards without a menu key.
 */
class TapHoldDirective extends Directive {
    private element?: HTMLElement;
    private onTap: Action = () => {};
    private onHold: Action = () => {};
    private timer?: number;
    private held = false;
    private heldTimer?: number;
    private startX = 0;
    private startY = 0;

    constructor(partInfo: PartInfo) {
        super(partInfo);
        if (partInfo.type !== PartType.ELEMENT) {
            throw new Error("tapHold() belongs on an element");
        }
    }

    render(_onTap: Action, _onHold: Action) {
        return nothing;
    }

    override update(part: ElementPart, [onTap, onHold]: [Action, Action]) {
        this.onTap = onTap;
        this.onHold = onHold;
        if (!this.element) {
            this.element = part.element as HTMLElement;
            this.listen(this.element);
        }
        return nothing;
    }

    private listen(element: HTMLElement): void {
        element.addEventListener("pointerdown", (event) => {
            if (event.button !== 0) {
                return;
            }
            this.cancel();
            window.clearTimeout(this.heldTimer);
            this.held = false;
            this.startX = event.clientX;
            this.startY = event.clientY;
            this.timer = window.setTimeout(() => {
                this.timer = undefined;
                this.hold();
            }, holdDelay);
        });
        element.addEventListener("pointermove", (event) => {
            const distance = Math.hypot(event.clientX - this.startX, event.clientY - this.startY);
            if (distance > moveTolerance) {
                this.cancel();
            }
        });
        element.addEventListener("pointerleave", () => this.cancel());
        for (const type of ["pointerup", "pointercancel"]) {
            element.addEventListener(type, () => {
                this.cancel();
                if (this.held) {
                    window.clearTimeout(this.heldTimer);
                    this.heldTimer = window.setTimeout(() => (this.held = false), heldReset);
                }
            });
        }
        // Android fires contextmenu on a long press as well; whichever comes
        // first wins, the other one finds `held` set
        element.addEventListener("contextmenu", (event) => {
            event.preventDefault();
            if (!this.held) {
                this.cancel();
                this.hold();
            }
        });
        element.addEventListener("keydown", (event) => {
            if (event.key === "Enter" && (event.shiftKey || event.altKey)) {
                // No click follows a prevented Enter
                event.preventDefault();
                this.onHold();
            }
        });
        element.addEventListener("click", (event) => {
            // A click after a hold only ends it. Keyboard clicks (detail 0)
            // never follow a hold, so a stale flag cannot swallow them
            const afterHold = this.held && event.detail !== 0;
            this.held = false;
            if (!afterHold) {
                this.onTap();
            }
        });
    }

    private hold(): void {
        this.held = true;
        this.onHold();
    }

    private cancel(): void {
        if (this.timer !== undefined) {
            window.clearTimeout(this.timer);
            this.timer = undefined;
        }
    }
}

export const tapHold = directive(TapHoldDirective);
