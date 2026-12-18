import json
from urllib.parse import quote

from odoo.tests import HttpCase, tagged
from odoo.tools import BinaryBytes


@tagged("post_install", "-at_install")
class TestAuthBrandingController(HttpCase):
    def test_preview_requires_an_authenticated_user(self):
        response = self.url_open("/auth_branding/preview")
        self.assertIn("/web/login", response.url)

    def test_theme_css_headers_and_conditional_request(self):
        response = self.url_open("/auth_branding/theme.css")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.headers["Content-Type"].startswith("text/css"))
        self.assertEqual(
            response.headers["Cache-Control"],
            "public, max-age=3600, must-revalidate",
        )
        self.assertTrue(response.headers["ETag"])

        cached_response = self.url_open(
            "/auth_branding/theme.css",
            headers={"If-None-Match": response.headers["ETag"]},
        )
        self.assertEqual(cached_response.status_code, 304)
        self.assertIn("--ab-primary-rgb:", response.text)
        self.assertIn("--ab-card-rgb: 255, 255, 255", response.text)

    def test_mesh_publication_and_preview(self):
        config = self.env["auth.branding.config"]._get_or_create_config()
        self.env.ref("auth_branding.preset_lagoon").apply_preset(config.id)
        config.action_publish()
        css = self.url_open("/auth_branding/theme.css").text
        self.assertIn("--ab-mesh-start: #79E3CC", css)
        self.assertIn("background: var(--ab-mesh)", css)
        self.assertIn(
            f"theme.css?company_id={config.company_id.id}&amp;v={config.active_version_id.id}",
            self.url_open("/web/login").text,
        )
        self.authenticate("admin", "admin")
        preview = self.url_open("/auth_branding/preview?mode=published")
        self.assertIn("background: var(--ab-mesh)", preview.text)
        self.assertIn("no-store", preview.headers["Cache-Control"])

    def test_panel_layouts_follow_publication_and_preview(self):
        config = self.env["auth.branding.config"]._get_or_create_config()
        for layout in ("horizon", "folio"):
            self.env.ref(f"auth_branding.preset_{layout}").apply_preset(config.id)
            config.action_publish()
            page = self.url_open("/web/login").text
            self.assertIn(f"ab-template-{layout}", page)
            self.assertIn("ab-template-split", page)
            self.assertEqual('class="ab-landscape"' in page, layout == "horizon")

        self.authenticate("admin", "admin")
        self.assertIn("ab-landscape", self.url_open(
            "/auth_branding/preview?template=horizon"
        ).text)
        self.assertNotIn("ab-landscape", self.url_open(
            "/auth_branding/preview?mode=published&template=horizon"
        ).text)

    def test_invalid_image_field_returns_not_found(self):
        response = self.url_open("/auth_branding/image/not_allowed")
        self.assertEqual(response.status_code, 404)

    def test_login_page_uses_published_title_favicon_and_social_style(self):
        config = (
            self.env["auth.branding.config"]
            .sudo()
            ._get_or_create_config(self.env.company.id)
        )
        config.write(
            {
                "page_title": "Welcome to {company}",
                "favicon": BinaryBytes(b"hello"),
                "social_button_style": "pill",
                "hide_social_labels": True,
                "template": "sidebar",
                "dark_mode": "on",
                "card_background_color": "#111827",
                "glassmorphism": True,
                "loading_animation_type": "progress",
                "powered_by_text": "Secured by Branding Test",
                "powered_by_url": "https://example.com/security",
            }
        )
        config.with_user(self.env.user).action_publish()

        response = self.url_open("/web/login")
        self.assertIn(
            f"<title>Welcome to {self.env.company.display_name}</title>",
            response.text,
        )
        self.assertIn("/auth_branding/image/favicon", response.text)
        self.assertIn("ab-social-pill", response.text)
        self.assertIn("ab-social-hide-labels", response.text)
        self.assertIn("ab-template-sidebar", response.text)
        self.assertIn("ab-dark-on", response.text)
        self.assertIn("ab-glass", response.text)
        self.assertIn("ab-loading-progress", response.text)
        self.assertIn("Secured by Branding Test", response.text)
        self.assertIn("https://example.com/security", response.text)

        theme = self.url_open("/auth_branding/theme.css")
        self.assertIn("--ab-card-rgb: 17, 24, 39", theme.text)

    def test_public_route_cannot_select_an_unrelated_company(self):
        other_company = self.env["res.company"].create(
            {"name": "Unrelated Branding Company"}
        )
        self.env["auth.branding.config"].sudo().create(
            {
                "company_id": other_company.id,
                "primary_color": "#010203",
            }
        )
        current_config = (
            self.env["auth.branding.config"]
            .sudo()
            ._get_or_create_config(self.env.company.id)
        )
        current_config.primary_color = "#445566"
        current_config.action_publish()

        response = self.url_open(
            f"/auth_branding/theme.css?company_id={other_company.id}"
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn("#445566", response.text)
        self.assertNotIn("#010203", response.text)

    def test_theme_route_uses_published_version_not_draft(self):
        config = (
            self.env["auth.branding.config"]
            .sudo()
            ._get_or_create_config(self.env.company.id)
        )
        config.primary_color = "#112233"
        config.with_user(self.env.user).action_publish()
        config.primary_color = "#445566"

        response = self.url_open("/auth_branding/theme.css")
        self.assertIn("#112233", response.text)
        self.assertNotIn("#445566", response.text)

    def test_theme_route_appends_only_published_custom_css(self):
        config = (
            self.env["auth.branding.config"]
            .sudo()
            ._get_or_create_config(self.env.company.id)
        )
        published_css = ".oe_login_form { max-width: 31rem; }"
        config.custom_css = published_css
        config.with_user(self.env.user).action_publish()
        config.custom_css = ".oe_login_form { max-width: 42rem; }"

        response = self.url_open("/auth_branding/theme.css")
        self.assertIn(published_css, response.text)
        self.assertNotIn("42rem", response.text)

    def test_preview_css_parameters_are_sanitized(self):
        self.authenticate("admin", "admin")
        payload = "#fff;}</style><script>alert(1)</script>"
        response = self.url_open(
            "/auth_branding/preview?primary_color=" + quote(payload)
        )
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("<script>alert(1)</script>", response.text)

    def test_preview_can_compare_draft_and_published_branding(self):
        config = (
            self.env["auth.branding.config"]
            .sudo()
            ._get_or_create_config(self.env.company.id)
        )
        config.write(
            {
                "primary_color": "#112233",
                "login_welcome_title": "Published welcome",
            }
        )
        config.with_user(self.env.user).action_publish()
        config.write(
            {
                "primary_color": "#445566",
                "login_welcome_title": "Draft welcome",
            }
        )
        self.authenticate("admin", "admin")

        published = self.url_open("/auth_branding/preview?mode=published")
        self.assertEqual(published.status_code, 200)
        self.assertIn("#112233", published.text)
        self.assertIn("Published welcome", published.text)
        self.assertNotIn("#445566", published.text)
        self.assertNotIn("Draft welcome", published.text)

        draft = self.url_open("/auth_branding/preview?mode=draft")
        self.assertEqual(draft.status_code, 200)
        self.assertIn("#445566", draft.text)
        self.assertIn("Draft welcome", draft.text)
        self.assertNotIn("Published welcome", draft.text)

    def test_preview_image_requires_login_and_rejects_unknown_fields(self):
        response = self.url_open("/auth_branding/preview/image/company_logo")
        self.assertIn("/web/login", response.url)

        self.authenticate("admin", "admin")
        response = self.url_open("/auth_branding/preview/image/not_allowed")
        self.assertEqual(response.status_code, 404)

    def test_branding_export_download(self):
        self.authenticate("admin", "admin")
        config = self.env["auth.branding.config"]._get_or_create_config()
        response = self.url_open(f"/auth_branding/export/{config.id}")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(
            response.headers["Content-Type"].startswith("application/json")
        )
        self.assertIn("attachment;", response.headers["Content-Disposition"])
        self.assertEqual(json.loads(response.content)["format"], "odoo_auth_branding")
