import { LitElement, css, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant } from "../ha-types";
import { t, type TranslationKey } from "../localize/localize";
import { cleanConfig, type SchemaItem } from "../editor-helpers";
import { addIcon, arrowDownIcon, arrowUpIcon, deleteIcon } from "../icons";
import {
    specialActionKinds,
    specialActionName,
    type HoldActionConfig,
    type SpecialAction,
} from "../special-actions";

/** What the form edits: the stored entry plus the confirmation as two fields. */
interface FormData {
    entity?: string;
    name?: string;
    hold_action?: HoldActionConfig;
    confirm?: boolean;
    confirm_text?: string;
}

/**
 * Editor section for the special functions on hold: a list with one form per
 * entry, like the places of the climate card. Fires `value-changed` with the
 * new list.
 */
@customElement("ha-dashboard-special-actions-editor")
export class HaDashboardSpecialActionsEditor extends LitElement {
    @property({ attribute: false }) hass?: HomeAssistant;
    @property({ attribute: false }) actions: SpecialAction[] = [];
    /** Devices to offer; empty offers every entity */
    @property({ attribute: false }) devices: string[] = [];
    @state() private editing?: number;

    private schemaCache?: { devices: string[]; confirm: boolean; schema: SchemaItem[] };

    private schema(confirm: boolean): SchemaItem[] {
        const cache = this.schemaCache;
        if (cache && cache.devices === this.devices && cache.confirm === confirm) {
            return cache.schema;
        }
        const entity = this.devices.length > 0 ? { include_entities: this.devices } : {};
        const schema: SchemaItem[] = [
            { name: "entity", selector: { entity } },
            { name: "name", selector: { text: {} } },
            { name: "hold_action", selector: { ui_action: { actions: specialActionKinds } } },
            { name: "confirm", selector: { boolean: {} } },
            ...(confirm ? [{ name: "confirm_text", selector: { text: {} } }] : []),
        ];
        this.schemaCache = { devices: this.devices, confirm, schema };
        return schema;
    }

    private save(actions: SpecialAction[]): void {
        this.actions = actions;
        this.dispatchEvent(
            new CustomEvent("value-changed", {
                detail: { value: actions },
                bubbles: true,
                composed: true,
            }),
        );
    }

    private computeLabel(item: SchemaItem): string {
        const keys: Record<string, TranslationKey> = {
            entity: "editor.special_entity",
            name: "editor.special_name",
            hold_action: "editor.hold_action",
            confirm: "editor.confirm",
            confirm_text: "editor.confirm_text",
        };
        return t(this.hass, keys[item.name]);
    }

    private formData(special: SpecialAction): FormData {
        const confirmation = special.hold_action?.confirmation;
        return {
            ...special,
            confirm: Boolean(confirmation),
            confirm_text: typeof confirmation === "object" ? confirmation.text : undefined,
        };
    }

    private handleChanged(index: number, event: CustomEvent<{ value: FormData }>): void {
        event.stopPropagation();
        const { confirm, confirm_text, hold_action, ...rest } = event.detail.value;
        const previous = this.actions[index]?.hold_action?.confirmation;
        // Keeps options set in YAML, such as exemptions, when the text changes
        const kept = typeof previous === "object" ? previous : {};
        const details = cleanConfig({ ...kept, text: confirm_text || undefined });
        // True asks with the default question; no entry means no question
        let confirmation: HoldActionConfig["confirmation"];
        if (confirm) {
            confirmation = Object.keys(details).length > 0 ? details : true;
        }
        const action = hold_action ? cleanConfig({ ...hold_action, confirmation }) : undefined;
        const actions = [...this.actions];
        actions[index] = cleanConfig({ ...rest, hold_action: action });
        this.save(actions);
    }

    private addEntry(): void {
        const actions = [...this.actions, {}];
        this.editing = actions.length - 1;
        this.save(actions);
    }

    private removeEntry(index: number): void {
        this.editing = undefined;
        this.save(this.actions.filter((_action, position) => position !== index));
    }

    private moveEntry(index: number, offset: number): void {
        const target = index + offset;
        const actions = [...this.actions];
        [actions[index], actions[target]] = [actions[target], actions[index]];
        if (this.editing === index) {
            this.editing = target;
        } else if (this.editing === target) {
            this.editing = index;
        }
        this.save(actions);
    }

    /** "Device · function", or a placeholder for a new entry. */
    private entryTitle(special: SpecialAction): string {
        const hass = this.hass;
        if (!special.entity && !special.hold_action) {
            return t(hass, "editor.special_new");
        }
        const device = special.entity
            ? (hass?.states[special.entity]?.attributes.friendly_name ?? special.entity)
            : t(hass, "editor.special_entity");
        return special.hold_action
            ? `${device} · ${specialActionName(hass, special)}`
            : String(device);
    }

    private renderIcon(path: string) {
        return html`<svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
        >
            <path d=${path} />
        </svg>`;
    }

    private renderEntry(special: SpecialAction, index: number) {
        const hass = this.hass;
        const title = this.entryTitle(special);
        const open = this.editing === index;
        const last = this.actions.length - 1;
        const data = this.formData(special);
        return html`<li class=${open ? "open" : ""}>
            <div class="row">
                <button
                    class="name"
                    aria-expanded=${String(open)}
                    aria-controls="special-${index}"
                    @click=${() => (this.editing = open ? undefined : index)}
                >
                    ${title}
                </button>
                <button
                    class="icon"
                    aria-label=${t(hass, "editor.move_up", { place: title })}
                    title=${t(hass, "editor.move_up", { place: title })}
                    ?disabled=${index === 0}
                    @click=${() => this.moveEntry(index, -1)}
                >
                    ${this.renderIcon(arrowUpIcon)}
                </button>
                <button
                    class="icon"
                    aria-label=${t(hass, "editor.move_down", { place: title })}
                    title=${t(hass, "editor.move_down", { place: title })}
                    ?disabled=${index === last}
                    @click=${() => this.moveEntry(index, 1)}
                >
                    ${this.renderIcon(arrowDownIcon)}
                </button>
                <button
                    class="icon"
                    aria-label=${t(hass, "editor.remove_special_action", { name: title })}
                    title=${t(hass, "editor.remove_special_action", { name: title })}
                    @click=${() => this.removeEntry(index)}
                >
                    ${this.renderIcon(deleteIcon)}
                </button>
            </div>
            ${
                open
                    ? html`<div id="special-${index}" class="form">
                          <ha-form
                              .hass=${hass}
                              .data=${data}
                              .schema=${this.schema(data.confirm === true)}
                              .computeLabel=${(item: SchemaItem) => this.computeLabel(item)}
                              @value-changed=${(event: CustomEvent<{ value: FormData }>) =>
                                  this.handleChanged(index, event)}
                          ></ha-form>
                      </div>`
                    : nothing
            }
        </li>`;
    }

    protected override render() {
        if (!this.hass) {
            return nothing;
        }
        return html`
            <h3>${t(this.hass, "editor.special_actions")}</h3>
            <p class="hint">${t(this.hass, "editor.special_actions_hint")}</p>
            ${
                this.actions.length > 0
                    ? html`<ul>
                          ${this.actions.map((special, index) => this.renderEntry(special, index))}
                      </ul>`
                    : nothing
            }
            <button class="add" @click=${this.addEntry}>
                ${this.renderIcon(addIcon)} ${t(this.hass, "editor.add_special_action")}
            </button>
        `;
    }

    static override styles = css`
        :host {
            display: flex;
            flex-direction: column;
            gap: 12px;
        }
        h3 {
            margin: 8px 0 0;
            font-size: 16px;
            font-weight: 500;
        }
        .hint {
            margin: -6px 0 0;
            font-size: 13px;
            color: var(--secondary-text-color, #5c6370);
        }
        ul {
            list-style: none;
            margin: 0;
            padding: 0;
            display: flex;
            flex-direction: column;
            gap: 8px;
        }
        li {
            border: 1px solid var(--divider-color, #e2e5ea);
            border-radius: 12px;
        }
        .row {
            display: flex;
            align-items: center;
            gap: 4px;
            padding: 4px;
        }
        button {
            font: inherit;
            color: inherit;
            cursor: pointer;
            background: transparent;
            border: 0;
            border-radius: 8px;
            min-height: 44px;
        }
        button:focus-visible {
            outline: 2px solid var(--primary-color, #2f6fd6);
            outline-offset: 2px;
        }
        button:disabled {
            cursor: default;
            opacity: 0.35;
        }
        .name {
            flex: 1;
            min-width: 0;
            text-align: start;
            padding: 0 12px;
            font-weight: 500;
            overflow-wrap: anywhere;
        }
        .icon {
            width: 44px;
            display: grid;
            place-items: center;
            color: var(--secondary-text-color, #5c6370);
        }
        .form {
            padding: 4px 12px 12px;
        }
        .add {
            align-self: flex-start;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 0 14px;
            border: 1px solid var(--divider-color, #e2e5ea);
            color: var(--primary-color, #2f6fd6);
        }
    `;
}

declare global {
    interface HTMLElementTagNameMap {
        "ha-dashboard-special-actions-editor": HaDashboardSpecialActionsEditor;
    }
}
