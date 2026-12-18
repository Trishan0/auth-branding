/** @odoo-module **/

import { Component, useProps, onWillStart, proxy, usePlugin } from "@odoo/owl";
import { NotificationPlugin } from "@web/core/notifications/notification_plugin";
import { registry } from "@web/core/registry";
import { standardWidgetProps } from "@web/views/widgets/standard_widget_props";
import { ConfirmationDialog } from "@web/core/confirmation_dialog/confirmation_dialog";
import { _t } from "@web/core/l10n/translation";
import { useService } from "@web/core/utils/hooks";


export class AuthBrandingPresetGallery extends Component {
    static template = "auth_branding.PresetGallery";
    props = useProps({ ...standardWidgetProps });

    setup() {
        this.orm = useService("orm");
        this.notification = usePlugin(NotificationPlugin);
        this.dialog = useService("dialog");
        this.state = proxy({
            loading: true,
            applyingId: null,
            selectedId: null,
            presets: [],
            query: "",
            category: "all",
        });

        onWillStart(async () => {
            const fields = await this.orm.call(
                "auth.branding.preset",
                "get_editor_fields",
                []
            );
            this.state.presets = await this.orm.searchRead(
                "auth.branding.preset",
                [["active", "=", true]],
                fields,
                { order: "sequence, name, id" }
            );
            this.state.loading = false;
        });
    }

    get visiblePresets() {
        const query = this.state.query.trim().toLocaleLowerCase();
        return this.state.presets.filter((preset) => {
            const match = [preset.name, preset.description, preset.template]
                .some((value) => value && value.toLocaleLowerCase().includes(query));
            const panels = ["split", "sidebar", "horizon", "folio"].includes(preset.template);
            switch (this.state.category) {
                case "panel": return match && panels;
                case "card": return match && !panels;
                case "custom": return match && !preset.is_system;
                default: return match;
            }
        });
    }

    isSelected(preset) {
        const data = this.props.record.data;
        return this.state.selectedId === preset.id &&
            Object.entries(this.appliedDesign).every(([name, value]) => data[name] === value);
    }

    getBackgroundStyle(preset) {
        if (preset.background_type === "mesh") {
            return `--ab-mesh-start: ${preset.gradient_start}; --ab-mesh-end: ${preset.gradient_end}; --ab-primary: ${preset.primary_color}; background: var(--ab-mesh)`;
        }
        if (preset.background_type === "solid") {
            return `background: ${preset.background_color}`;
        }
        return `background: linear-gradient(${preset.gradient_direction}, ${preset.gradient_start}, ${preset.gradient_end})`;
    }

    async applyPreset(preset) {
        this.state.applyingId = preset.id;
        try {
            const values = await this.orm.call(
                "auth.branding.preset",
                "get_values_for_editor",
                [[preset.id]]
            );
            await this.props.record.update(values);
            this.appliedDesign = Object.fromEntries(
                Object.keys(values).filter((name) => name !== "background_image")
                    .map((name) => [name, this.props.record.data[name]])
            );
            this.state.selectedId = preset.id;
            this.notification.add(_t("%s applied to the preview.", preset.name), {
                title: _t("Theme applied"),
                type: "success",
            });
        } finally {
            this.state.applyingId = null;
        }
    }

    deletePreset(preset) {
        this.dialog.add(ConfirmationDialog, {
            title: _t("Delete custom theme?"),
            body: _t(
                "%s will be permanently removed. Your current draft is not changed.",
                preset.name
            ),
            confirmLabel: _t("Delete Theme"),
            confirm: async () => {
                await this.orm.unlink("auth.branding.preset", [preset.id]);
                this.state.presets = this.state.presets.filter(
                    (item) => item.id !== preset.id
                );
                if (this.state.selectedId === preset.id) {
                    this.state.selectedId = null;
                }
                this.notification.add(_t("%s deleted.", preset.name), {
                    title: _t("Theme deleted"),
                    type: "success",
                });
            },
        });
    }
}

registry.category("view_widgets").add("auth_branding_preset_gallery", {
    component: AuthBrandingPresetGallery,
});
