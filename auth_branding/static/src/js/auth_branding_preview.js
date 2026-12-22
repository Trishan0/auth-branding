/** @odoo-module **/

import { registry } from "@web/core/registry";
import { Component, onMounted, onWillUnmount, proxy, signal, useOnChange, useProps } from "@odoo/owl";
import { standardFieldProps } from "@web/views/fields/standard_field_props";
import { standardWidgetProps } from "@web/views/widgets/standard_widget_props";

// 1. Color Field Component
export class AuthBrandingColorField extends Component {
    static template = "auth_branding.ColorField";
    props = useProps({ ...standardFieldProps });

    setup() {
        this.state = proxy({ color: this.color });
        useOnChange(() => [this.color], () => {
            this.state.color = this.color;
        });
    }

    get color() {
        return this.props.record.data[this.props.name] || "#000000";
    }

    onColorInput(ev) {
        if (this.props.readonly) {
            return;
        }
        const val = ev.target.value;
        this.state.color = val;
        this.props.record.update({ [this.props.name]: val });
    }

    onTextInput(ev) {
        if (this.props.readonly) {
            return;
        }
        const val = ev.target.value;
        this.state.color = val;
        if (/^#[0-9A-F]{6}$/i.test(val)) {
            this.props.record.update({ [this.props.name]: val });
        }
    }
}
registry.category("fields").add("auth_branding_color", {
    component: AuthBrandingColorField,
});

// 2. Template Picker Field Component
export class AuthBrandingTemplatePicker extends Component {
    static template = "auth_branding.TemplatePicker";
    props = useProps({ ...standardFieldProps });

    get selected() {
        return this.props.record.data[this.props.name];
    }

    selectTemplate(templateName) {
        if (this.props.readonly) {
            return;
        }
        this.props.record.update({ [this.props.name]: templateName });
    }
}
registry.category("fields").add("auth_branding_template_picker", {
    component: AuthBrandingTemplatePicker,
});


export const PREVIEW_FIELDS = [
    "company_id", "template", "tagline", "primary_color", "secondary_color",
    "background_type", "background_color", "gradient_start", "gradient_end",
    "gradient_direction", "background_overlay_opacity", "font_family", "text_color",
    "input_border_radius", "button_border_radius", "button_color", "button_text_color",
    "show_manage_databases", "show_powered_by_odoo", "split_alignment",
    "card_background_color", "glassmorphism", "glassmorphism_blur",
    "glassmorphism_opacity", "custom_footer_text", "login_welcome_title",
    "login_welcome_subtitle", "signup_welcome_title", "signup_welcome_subtitle",
    "reset_welcome_title", "reset_welcome_subtitle", "page_title", "page_title_signup",
    "page_title_reset", "social_button_style", "hide_social_labels", "terms_url",
    "privacy_url", "terms_label", "privacy_label",
    "dark_mode", "show_loading_animation", "loading_animation_type",
    "powered_by_text", "powered_by_url",
    "custom_css",
];

const DEVICES = {
    desktop: [1280, 800],
    tablet: [768, 1024],
    mobile: [390, 844],
};
export class AuthBrandingPreview extends Component {
    static template = "auth_branding.PreviewWidget";
    props = useProps({ ...standardWidgetProps });
    previewFrame = signal(null);
    shell = signal(null);

    get viewport() {
        const [width, height] = DEVICES[this.state.device];
        const scale = this.state.zoom || Math.min(
            1, this.state.availableWidth / width, this.state.availableHeight / height
        );
        return {
            width, height, scale,
            percent: Math.round(scale * 100),
            style: `--ab-preview-width:${width}px;--ab-preview-height:${height}px;--ab-preview-scale:${scale}`,
        };
    }

    setup() {
        this.state = proxy({
            page: "login",
            device: "desktop",
            mode: "draft",
            iframeSrc: "",
            ready: false,
            zoom: 0,
            compare: false,
            divider: 50,
            availableWidth: 420,
            availableHeight: 660,
        });
        const fitHeight = () => {
            // Leave room for the workspace header and the device toolbar.
            this.state.availableHeight = Math.max(240, window.innerHeight - 380);
        };
        const observer = new ResizeObserver(([entry]) => {
            this.state.availableWidth = Math.max(1, Math.floor(entry.contentRect.width));
        });
        // Odoo can start the lazy frontend bundle after the frame's load event.
        const onReceiverReady = (event) => {
            if (
                event.origin === window.location.origin &&
                event.source === this.previewFrame()?.contentWindow &&
                event.data?.type === "auth_branding:ready"
            ) {
                this.onIframeLoad();
            }
        };
        onMounted(() => {
            observer.observe(this.shell());
            fitHeight();
            window.addEventListener("resize", fitHeight);
            window.addEventListener("message", onReceiverReady);
        });
        onWillUnmount(() => window.removeEventListener("message", onReceiverReady));
        onWillUnmount(() => window.removeEventListener("resize", fitHeight));
        onWillUnmount(() => observer.disconnect());

        // Reload the iframe only when the page structure changes.
        useOnChange(
            () => {
                const data = this.props.record.data;
                return [
                    this.state.page,
                    this.state.mode,
                    this.extractValue(data.company_id),
                    data.template,
                ];
            },
            () => {
                const newSrc = this.buildPreviewUrl(this.props.record.data);
                clearTimeout(this.reloadTimeout);
                if (this.state.iframeSrc === newSrc) {
                    return;
                }
                this.reloadTimeout = setTimeout(() => {
                    this.state.ready = false;
                    this.state.iframeSrc = newSrc;
                }, 120);
            }
        );

        // Push every other change to the loaded iframe without reloading it.
        useOnChange(
            () => [
                this.state.mode,
                this.state.page,
                ...PREVIEW_FIELDS.map((fieldName) =>
                    this.extractValue(this.props.record.data[fieldName])
                ),
            ],
            () => this.sendPreviewUpdate()
        );

        onWillUnmount(() => clearTimeout(this.reloadTimeout));
    }

    extractValue(value) {
        if (Array.isArray(value)) {
            return value[0];
        }
        if (value && typeof value === "object" && value.id) {
            return value.id;
        }
        return value;
    }

    getPreviewValues() {
        const data = this.props.record.data;
        const values = Object.fromEntries(
            PREVIEW_FIELDS.map((fieldName) => [
                fieldName,
                this.extractValue(data[fieldName]),
            ])
        );
        if (this.state.page === "signup") {
            values.login_welcome_title = values.signup_welcome_title;
            values.login_welcome_subtitle = values.signup_welcome_subtitle;
        } else if (this.state.page === "reset") {
            values.login_welcome_title = values.reset_welcome_title;
            values.login_welcome_subtitle = values.reset_welcome_subtitle;
        }
        return values;
    }

    get savedPreviewUrl() {
        return this.buildPreviewUrl(this.props.record.data, false);
    }

    get publishedUrl() {
        return this.buildPreviewUrl(this.props.record.data, false, "published");
    }

    zoomBy(amount) {
        this.state.zoom = Math.min(2, Math.max(0.2, (this.viewport.percent + amount) / 100));
    }

    toggleCompare() {
        this.state.mode = "draft";
        this.state.compare = !this.state.compare;
    }

    buildPreviewUrl(data, embedded = true, mode = this.state.mode) {
        const params = new URLSearchParams({
            page: this.state.page,
            mode,
        });
        const companyId = this.extractValue(data.company_id);
        if (companyId) {
            params.set("company_id", companyId);
        }
        // Only layout needs server rendering. Send draft copy and styling via postMessage.
        if (embedded && mode === "draft") {
            params.set("embedded", "1");
            if (data.template) {
                params.set("template", data.template);
            }
        }
        return `/auth_branding/preview?${params}`;
    }

    sendPreviewUpdate() {
        if (
            !this.state.ready ||
            this.state.mode !== "draft" ||
            this.state.iframeSrc !== this.buildPreviewUrl(this.props.record.data)
        ) {
            return;
        }
        const frameWindow = this.previewFrame()?.contentWindow;
        if (!frameWindow) {
            return;
        }
        frameWindow.postMessage(
            { type: "auth_branding:update", values: this.getPreviewValues() },
            window.location.origin
        );
    }

    onIframeLoad() {
        this.state.ready = true;
        this.sendPreviewUpdate();
    }

    setPage(page) {
        this.state.page = page;
    }

    setMode(mode) {
        this.state.compare = false;
        this.state.mode = mode;
    }

    setDevice(device) {
        this.state.device = device;
    }

    get livePageUrl() {
        return {
            login: "/web/login",
            signup: "/web/signup",
            reset: "/web/reset_password",
        }[this.state.page];
    }
}

registry.category("view_widgets").add("auth_branding_preview", {
    component: AuthBrandingPreview,
});
