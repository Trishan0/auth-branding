/** @odoo-module **/

import { Component, useProps, usePlugin } from "@odoo/owl";
import { NotificationPlugin } from "@web/core/notifications/notification_plugin";
import { registry } from "@web/core/registry";
import { standardWidgetProps } from "@web/views/widgets/standard_widget_props";
import { _t } from "@web/core/l10n/translation";


function rgbFromHex(value, fallback) {
    const color = /^#[0-9a-f]{6}$/i.test(value || "") ? value : fallback;
    return [1, 3, 5].map((offset) => parseInt(color.slice(offset, offset + 2), 16));
}

function luminance(color) {
    const channels = rgbFromHex(color, "#000000").map((channel) => {
        const value = channel / 255;
        return value <= 0.04045
            ? value / 12.92
            : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

export function contrastRatio(first, second) {
    const lighter = Math.max(luminance(first), luminance(second));
    const darker = Math.min(luminance(first), luminance(second));
    return (lighter + 0.05) / (darker + 0.05);
}

export function bestReadableColor(backgrounds) {
    const candidates = ["#111827", "#FFFFFF"];
    const best = candidates
        .map((color) => ({
            color,
            score: Math.min(
                ...backgrounds.map((background) => contrastRatio(color, background))
            ),
        }))
        .sort((first, second) => second.score - first.score)[0];
    // Near middle gray even slate can miss 4.5 while pure black passes.
    return best.score < 4.5 &&
        backgrounds.every((bg) => contrastRatio("#000000", bg) >= 4.5)
        ? "#000000"
        : best.color;
}

export class AuthBrandingAccessibility extends Component {
    static template = "auth_branding.AccessibilityChecks";
    props = useProps({ ...standardWidgetProps });

    setup() {
        this.notification = usePlugin(NotificationPlugin);
    }

    get checks() {
        const values = this.props.record.data;
        const lightSurface = {
            card: values.card_background_color || "#FFFFFF",
            text: values.text_color || "#212529",
        };
        const darkSurface = {
            card: "#111827",
            text: "#E5E7EB",
            link: "#93C5FD",
        };
        const surfaces = values.dark_mode === "on"
            ? [darkSurface]
            : values.dark_mode === "auto"
              ? [lightSurface, darkSurface]
              : [lightSurface];
        const lowestText = Math.min(
            ...surfaces.map((surface) => contrastRatio(surface.text, surface.card))
        );
        const lowestLink = Math.min(
            ...surfaces.map((surface) =>
                contrastRatio(
                    surface.link || values.primary_color || "#714B67",
                    surface.card
                )
            )
        );
        const button = contrastRatio(
            values.button_text_color || "#FFFFFF",
            values.button_color || "#714B67"
        );
        return [
            {
                key: "text",
                label: _t("Body text contrast"),
                ratio: lowestText,
                pass: lowestText >= 4.5,
                hint: _t("Text and card background should reach 4.5:1."),
                update: {
                    text_color: bestReadableColor([lightSurface.card]),
                },
            },
            {
                key: "button",
                label: _t("Button label contrast"),
                ratio: button,
                pass: button >= 4.5,
                hint: _t("Button text and button color should reach 4.5:1."),
                update: {
                    button_text_color: bestReadableColor([
                        values.button_color || "#714B67",
                    ]),
                },
            },
            {
                key: "link",
                label: _t("Link color contrast"),
                ratio: lowestLink,
                pass: lowestLink >= 4.5,
                hint: _t("Primary-color links should reach 4.5:1 on the card."),
                update: {
                    primary_color: bestReadableColor([lightSurface.card]),
                },
            },
        ];
    }

    get passedCount() {
        return this.checks.filter((check) => check.pass).length;
    }

    formatRatio(ratio) {
        return `${ratio.toFixed(2)}:1`;
    }

    async fixChecks(checks) {
        const updates = checks.filter((check) => !check.pass).map((check) => check.update);
        await this.props.record.update(Object.assign({}, ...updates));
        this.notification.add(_t("Contrast color updated. Review it in the preview."), {
            type: "success",
        });
    }
}

registry.category("view_widgets").add("auth_branding_accessibility", {
    component: AuthBrandingAccessibility,
});
