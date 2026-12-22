/** @odoo-module **/

import { Component, onMounted, onWillUnmount, proxy, useOnChange, useProps } from "@odoo/owl";
import { registry } from "@web/core/registry";
import { standardWidgetProps } from "@web/views/widgets/standard_widget_props";
import { PREVIEW_FIELDS } from "./auth_branding_preview";

const DESIGN_FIELDS = PREVIEW_FIELDS.filter((name) => name !== "company_id");
const THEME_KEY = "auth_branding.editor.theme";
const LIMIT = 40;

// Store only changed scalar values. Images and company references never enter history.
export class DesignHistory {
    past = [];
    future = [];

    capture(values, reset) {
        const previous = this.current;
        this.current = values;
        if (reset || !previous) {
            this.past = [];
            this.future = [];
            return;
        }
        const keys = Object.keys(values).filter((key) => previous[key] !== values[key]);
        if (!keys.length) {
            return;
        }
        const select = (source) => Object.fromEntries(keys.map((key) => [key, source[key]]));
        const last = this.past.at(-1);
        const now = Date.now();
        // Coalesce a continuous color drag or typing burst, but keep presets atomic.
        if (keys.length === 1 && last?.field === keys[0] && now - last.time < 450) {
            last.after = select(values);
            last.time = now;
            if (last.before[last.field] === values[last.field]) {
                this.past.pop();
            }
        } else {
            this.past.push({
                before: select(previous), after: select(values),
                field: keys.length === 1 ? keys[0] : null, time: now,
            });
            if (this.past.length > LIMIT) {
                this.past.shift();
            }
        }
        this.future = [];
    }
}

class StudioControls extends Component {
    static template = "auth_branding.StudioControls";
    props = useProps({ ...standardWidgetProps });

    setup() {
        this.history = new DesignHistory();
        this.state = proxy({
            full: false, collapsed: false, busy: false, undo: 0, redo: 0,
            theme: this.readTheme(),
        });
        useOnChange(
            () => {
                const record = this.props.record;
                return [record.resId, record.dirty, ...DESIGN_FIELDS.map((key) => record.data[key])];
            },
            () => {
                const record = this.props.record;
                if (!this.state.busy) {
                    this.history.capture(this.snapshot(), !record.dirty || record.resId !== this.recordId);
                    this.recordId = record.resId;
                    this.refresh();
                }
            }
        );
        const escape = (event) => {
            if (event.key === "Escape" && this.state.full && !event.defaultPrevented &&
                !document.querySelector(".modal.show")) {
                this.state.full = false;
            }
        };
        onMounted(() => window.addEventListener("keydown", escape));
        onWillUnmount(() => window.removeEventListener("keydown", escape));
    }

    snapshot() {
        const data = this.props.record.data;
        return Object.fromEntries(DESIGN_FIELDS.map((key) => [key, data[key]]));
    }

    refresh() {
        this.state.undo = this.history.past.length;
        this.state.redo = this.history.future.length;
    }

    async step(redo) {
        const { past, future } = this.history;
        const [from, to] = redo ? [future, past] : [past, future];
        const change = from.at(-1);
        if (!change || this.state.busy) {
            return;
        }
        this.state.busy = true;
        try {
            await this.props.record.update(redo ? change.after : change.before);
            change.time = 0;
            to.push(from.pop());
            this.history.current = this.snapshot();
            this.refresh();
        } finally {
            this.state.busy = false;
        }
    }

    readTheme() {
        try {
            const theme = window.localStorage.getItem(THEME_KEY);
            return ["light", "dark"].includes(theme) ? theme : "auto";
        } catch {
            return "auto";
        }
    }

    setTheme(ev) {
        this.state.theme = ev.target.value;
        try {
            window.localStorage.setItem(THEME_KEY, this.state.theme);
        } catch {
            // Storage can be disabled. The current session still uses the chosen theme.
        }
    }
}

registry.category("view_widgets").add("auth_branding_studio_controls", { component: StudioControls });
