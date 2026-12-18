from odoo.tests import HttpCase, tagged


WAIT_FOR_JS = """
    const waitFor = async (selector, root = document) => {
        for (let attempt = 0; attempt < 100; attempt++) {
            const element = root.querySelector(selector);
            if (element) {
                return element;
            }
            await new Promise((resolve) => setTimeout(resolve, 100));
        }
        throw new Error(`Element not found: ${selector}`);
    };
"""


@tagged("post_install", "-at_install")
class TestAuthBrandingUi(HttpCase):
    def test_brand_studio_widgets_render_and_apply_preset(self):
        config = self.env["auth.branding.config"]._get_or_create_config()
        config.primary_color = "#714B67"
        preset = self.env.ref("auth_branding.preset_corporate_blue")
        code = WAIT_FOR_JS + """
            (async () => {
                await waitFor(".ab-design-health");
                await waitFor(".ab-preview-iframe[src*='/auth_branding/preview']");
                await waitFor(".ab-preset-card");
                const card = [...document.querySelectorAll(".ab-preset-card")].find(
                    (element) => element.textContent.includes("%s")
                );
                if (!card) {
                    throw new Error("Preset card not rendered");
                }
                card.click();
                await waitFor(".ab-preset-card.is-selected");

                (await waitFor(".o_notebook .nav-link[name='brand']")).click();
                const colorInput = await waitFor(
                    "div[name='primary_color'] .ab-color-field input[type=color]"
                );
                if (colorInput.value.toLowerCase() !== "#2563eb") {
                    throw new Error(`Preset not applied to the record: ${colorInput.value}`);
                }

                const hex = await waitFor("div[name='primary_color'] input[type=text]");
                hex.value = "#123456";
                hex.dispatchEvent(new Event("input", {bubbles: true}));
                const preview = await waitFor(".ab-preview-iframe");
                for (let attempt = 0; attempt < 100; attempt++) {
                    const color = preview.contentDocument?.documentElement.style
                        .getPropertyValue("--ab-primary");
                    if (color === "#123456") {
                        break;
                    }
                    if (attempt === 99) {
                        throw new Error("Unsaved color did not reach preview");
                    }
                    await new Promise(resolve => setTimeout(resolve, 50));
                }
                (await waitFor(".o_notebook .nav-link[name='layout']")).click();
                await waitFor(".ab-template-card.active");

                // Applying a preset only changes the unsaved draft: discard it.
                (await waitFor(".o_form_button_cancel")).click();
                for (let attempt = 0; document.querySelector(".o_form_dirty"); attempt++) {
                    if (attempt > 50) {
                        throw new Error("Form changes were not discarded");
                    }
                    await new Promise((resolve) => setTimeout(resolve, 100));
                }
                console.log("test successful");
            })().catch((error) => console.error(error.message));
        """ % preset.name
        self.browser_js(
            f"/odoo/auth.branding.config/{config.id}", code, login="admin", timeout=120
        )

    def test_studio_workspace_history_filters_and_compare(self):
        config = self.env["auth.branding.config"]._get_or_create_config()
        config.template = "centered"
        config.action_publish()
        code = WAIT_FOR_JS + """
            (async () => {
                const click = async selector => (await waitFor(selector)).click();
                await click(".ab-full-toggle");
                await waitFor(".ab-controls.is-full");
                const select = await waitFor(".ab-controls select");
                select.value = "dark";
                select.dispatchEvent(new Event("change"));
                await waitFor('.ab-controls[data-theme="dark"]');
                const search = await waitFor(".ab-filter input");
                search.value = "Dawn";
                search.dispatchEvent(new Event("input"));
                await waitFor(".ab-preset-art[data-layout=horizon]");
                await click(".ab-preset-card:has([data-layout=horizon])");
                await waitFor('iframe[src*="template=horizon"]');
                await click(".ab-undo:not(:disabled)");
                await waitFor('iframe[src*="template=centered"]');
                await click(".ab-redo:not(:disabled)");
                await waitFor('iframe[src*="template=horizon"]');
                await click(".ab-compare");
                await waitFor('.ab-before iframe[src*="mode=published"]');
                const slider = await waitFor(".ab-wipe");
                slider.value = "25";
                slider.dispatchEvent(new Event("input"));
                await waitFor('.ab-divider[style*="25%"]');
                await click(".ab-sidebar-toggle");
                await waitFor(".ab-controls.is-collapsed");
                if (document.querySelector(".o_auth_branding_editor").offsetWidth) {
                    throw new Error("Editor did not collapse");
                }
                await click(".ab-sidebar-toggle");
                await click(".ab-full-toggle");
                await click(".o_form_button_cancel");
                await waitFor(".ab-undo:disabled");
                console.log("test successful");
            })().catch(error => console.error(error.message));
        """
        self.browser_js(
            f"/odoo/auth.branding.config/{config.id}", code, login="admin", timeout=60
        )

    def test_repair_low_contrast_palette(self):
        config = self.env["auth.branding.config"]._get_or_create_config()
        config.write({
            "card_background_color": "#777777", "text_color": "#777777",
            "primary_color": "#777777", "button_color": "#000000",
            "button_text_color": "#FFFFFF", "dark_mode": "off",
        })
        code = WAIT_FOR_JS + """
            (async () => {
                (await waitFor(".ab-design-health summary")).click();
                (await waitFor(".ab-fix-all")).click();
                await waitFor(".ab-design-health.is-passing");
                (await waitFor(".o_notebook .nav-link[name='brand']")).click();
                const hex = await waitFor("div[name='primary_color'] input[type=text]");
                if (hex.value !== "#000000") {
                    throw new Error("Mid-tone repair did not select black");
                }
                (await waitFor(".o_form_button_cancel")).click();
                await waitFor(".ab-fix-all");
                console.log("test successful");
            })().catch(error => console.error(error.message));
        """
        self.browser_js(
            f"/odoo/auth.branding.config/{config.id}", code, login="admin", timeout=60
        )

    def test_mesh_preview_and_published_isolation(self):
        config = self.env["auth.branding.config"]._get_or_create_config()
        config.write({"template": "centered", "background_type": "solid"})
        config.action_publish()
        self.env.ref("auth_branding.preset_lagoon").apply_preset(config.id)
        code = WAIT_FOR_JS + """
            (async () => {
                const frame = await waitFor(".ab-preview-iframe[src*='mode=draft']");
                const waitForMode = async (mode) => {
                    for (let i = 0; i < 100; i++) {
                        if (frame.contentDocument?.querySelector('[data-preview-mode="' + mode + '"]')
                            && frame.contentDocument.readyState === "complete") {
                            return;
                        }
                        await new Promise(resolve => setTimeout(resolve, 50));
                    }
                    throw new Error("Missing preview: " + mode);
                };
                await waitForMode("draft");
                if (frame.src.includes("powered_by_url=") || frame.src.includes("primary_color=")) {
                    throw new Error("Editor data included in preview URL");
                }
                const background = () => frame.contentWindow.getComputedStyle(
                    frame.contentDocument.body
                ).backgroundImage;
                if (!background().includes("radial-gradient")) {
                    throw new Error("Missing mesh: " + background());
                }
                (await waitFor('[aria-label="Mobile preview"]')).click();
                await waitFor('[aria-label="Mobile preview"][aria-pressed="true"]');
                if (frame.offsetWidth !== 390) {
                    throw new Error("Wrong mobile viewport");
                }
                (await waitFor(".ab-size-toggle")).click();
                await waitFor(".ab-preview-container[data-scale='1']");
                if (frame.getBoundingClientRect().width !== 390) {
                    throw new Error("Actual size is still scaled");
                }
                document.querySelector('[aria-label="Preview source"] button:last-child').click();
                await waitForMode("published");
                frame.contentWindow.postMessage({
                    type: "auth_branding:update", values: {background_type: "mesh"}
                }, location.origin);
                await new Promise(resolve => setTimeout(resolve, 100));
                if (background().includes("radial-gradient")) {
                    throw new Error("Draft leaked into published preview");
                }
                console.log("test successful");
            })().catch(error => console.error(error.message));
        """
        self.browser_js(
            f"/odoo/auth.branding.config/{config.id}", code, login="admin", timeout=60
        )

    def test_login_page_renders_without_javascript_errors(self):
        self.browser_js(
            "/web/login",
            WAIT_FOR_JS + """
                waitFor("body.ab-template-centered .oe_login_form")
                    .then(() => console.log("test successful"))
                    .catch((error) => console.error(error.message));
            """,
        )
