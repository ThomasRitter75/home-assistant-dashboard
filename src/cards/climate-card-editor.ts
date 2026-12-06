import { LitElement, css, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant } from "../ha-types";
import { t, type TranslationKey } from "../localize/localize";
import { cleanConfig, fireConfigChanged, loadHaForm, type SchemaItem } from "../editor-helpers";
import { addIcon, arrowDownIcon, arrowUpIcon, deleteIcon } from "../icons";
import { placeName, type ClimateCardConfig, type ClimatePlace } from "../climate-places";

const cardSchema: SchemaItem[] = [{ name: "title", selector: { text: {} } }];

// Sensors of the matching device class, or a weather entity (its attributes are used)
function valueField(name: "temperature" | "humidity"): SchemaItem {
    return {
        name,
        selector: {
            entity: {
                filter: [{ domain: "sensor", device_class: name }, { domain: "weather" }],
            },
        },
    };
}

function percentField(name: string): SchemaItem {
    return {
        name,
        selector: {
            number: { min: 0, max: 100, step: 1, mode: "box", unit_of_measurement: "%" },
        },
    };
}

const placeSchema: SchemaItem[] = [
    { name: "name", selector: { text: {} } },
    valueField("temperature"),
    valueField("humidity"),
    { name: "target", selector: { boolean: {} } },
    percentField("humidity_min"),
    percentField("humidity_max"),
];

/**
 * Visual editor for the climate card: a title and a list of places. Each place
 * is edited with Home Assistant's <ha-form>. The list itself is built here,
 * as HA's object list selector needs a newer HA version.
 */
@customElement("ha-dashboard-climate-card-editor")
export class HaDashboardClimateCardEditor extends LitElement {
    @property({ attribute: false }) hass?: HomeAssistant;
    @state() private config?: ClimateCardConfig;
    @state() private editing?: number;

    setConfig(config: ClimateCardConfig): void {
        this.config = config;
    }

    override connectedCallback(): void {
        super.connectedCallback();
        this.prepareForm();
    }

    private async prepareForm(): Promise<void> {
        await loadHaForm();
        this.requestUpdate();
    }

    private get places(): ClimatePlace[] {
        return this.config?.places ?? [];
    }

    private savePlaces(places: ClimatePlace[], title = this.config?.title): void {
        this.config = cleanConfig({
            ...this.config,
            type: this.config?.type ?? "custom:ha-dashboard-climate-card",
            title,
            places: places.map((place) => cleanConfig(place)),
        });
        fireConfigChanged(this, this.config);
    }

    private computeLabel(item: SchemaItem): string {
        const key = item.name === "title" ? "editor.title" : `editor.${item.name}`;
        return t(this.hass, key as TranslationKey);
    }

    private computeHelper(item: SchemaItem): string | undefined {
        return item.name === "temperature" || item.name === "humidity"
            ? t(this.hass, "editor.weather_hint")
            : undefined;
    }

    private handleTitleChanged(event: CustomEvent<{ value: { title?: string } }>): void {
        event.stopPropagation();
        this.savePlaces(this.places, event.detail.value.title);
    }

    private handlePlaceChanged(index: number, event: CustomEvent<{ value: ClimatePlace }>): void {
        event.stopPropagation();
        const places = [...this.places];
        // On is the default and needs no entry
        const { target, ...rest } = event.detail.value;
        places[index] = target === false ? { ...rest, target } : rest;
        this.savePlaces(places);
    }

    private toggleEditing(index: number): void {
        this.editing = this.editing === index ? undefined : index;
    }

    private addPlace(): void {
        const places = [...this.places, {}];
        this.editing = places.length - 1;
        this.savePlaces(places);
    }

    private removePlace(index: number): void {
        const places = this.places.filter((_place, position) => position !== index);
        this.editing = undefined;
        this.savePlaces(places);
    }

    private movePlace(index: number, offset: number): void {
        const target = index + offset;
        const places = [...this.places];
        [places[index], places[target]] = [places[target], places[index]];
        if (this.editing === index) {
            this.editing = target;
        } else if (this.editing === target) {
            this.editing = index;
        }
        this.savePlaces(places);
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

    private renderPlace(place: ClimatePlace, index: number) {
        const hass = this.hass;
        const name = placeName(hass, place, index);
        const open = this.editing === index;
        const last = this.places.length - 1;
        return html`<li class=${open ? "open" : ""}>
            <div class="row">
                <button
                    class="name"
                    aria-expanded=${String(open)}
                    aria-controls="place-${index}"
                    @click=${() => this.toggleEditing(index)}
                >
                    ${name}
                </button>
                <button
                    class="icon"
                    aria-label=${t(hass, "editor.move_up", { place: name })}
                    title=${t(hass, "editor.move_up", { place: name })}
                    ?disabled=${index === 0}
                    @click=${() => this.movePlace(index, -1)}
                >
                    ${this.renderIcon(arrowUpIcon)}
                </button>
                <button
                    class="icon"
                    aria-label=${t(hass, "editor.move_down", { place: name })}
                    title=${t(hass, "editor.move_down", { place: name })}
                    ?disabled=${index === last}
                    @click=${() => this.movePlace(index, 1)}
                >
                    ${this.renderIcon(arrowDownIcon)}
                </button>
                <button
                    class="icon"
                    aria-label=${t(hass, "editor.remove_place", { place: name })}
                    title=${t(hass, "editor.remove_place", { place: name })}
                    @click=${() => this.removePlace(index)}
                >
                    ${this.renderIcon(deleteIcon)}
                </button>
            </div>
            ${
                open
                    ? html`<div id="place-${index}" class="place-form">
                          <ha-form
                              .hass=${hass}
                              .data=${{ ...place, target: place.target !== false }}
                              .schema=${placeSchema}
                              .computeLabel=${(item: SchemaItem) => this.computeLabel(item)}
                              .computeHelper=${(item: SchemaItem) => this.computeHelper(item)}
                              @value-changed=${(event: CustomEvent<{ value: ClimatePlace }>) =>
                                  this.handlePlaceChanged(index, event)}
                          ></ha-form>
                      </div>`
                    : nothing
            }
        </li>`;
    }

    protected override render() {
        if (!this.hass || !this.config) {
            return nothing;
        }
        return html`
            <ha-form
                .hass=${this.hass}
                .data=${{ title: this.config.title }}
                .schema=${cardSchema}
                .computeLabel=${(item: SchemaItem) => this.computeLabel(item)}
                @value-changed=${this.handleTitleChanged}
            ></ha-form>
            <h3>${t(this.hass, "editor.places")}</h3>
            <ul>
                ${this.places.map((place, index) => this.renderPlace(place, index))}
            </ul>
            <button class="add" @click=${this.addPlace}>
                ${this.renderIcon(addIcon)} ${t(this.hass, "editor.add_place")}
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
            text-align: start;
            padding: 0 12px;
            font-weight: 500;
        }
        .icon {
            width: 44px;
            display: grid;
            place-items: center;
            color: var(--secondary-text-color, #5c6370);
        }
        .place-form {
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
        "ha-dashboard-climate-card-editor": HaDashboardClimateCardEditor;
    }
}
