from odoo.exceptions import UserError, ValidationError
from odoo.tests.common import TransactionCase, new_test_user
from odoo.tools import BinaryBytes


class TestAuthBrandingPreset(TransactionCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.config = cls.env["auth.branding.config"]._get_or_create_config()
        cls.system_preset = cls.env.ref("auth_branding.preset_corporate_blue")

    def test_system_preset_applies_to_config(self):
        self.system_preset.apply_preset(self.config.id)
        self.assertEqual(self.config.template, "split")
        self.assertEqual(self.config.primary_color, "#2563EB")
        self.assertEqual(self.config.background_type, "gradient")

    def test_folio_palette_preserves_existing_photo(self):
        self.config.background_image = BinaryBytes(b"company photo")
        preset = self.env.ref("auth_branding.preset_folio")
        self.assertNotIn("background_image", preset.get_values_for_editor())
        preset.apply_preset(self.config.id)
        self.assertEqual(self.config.background_image.content, b"company photo")

    def test_dark_elegance_remains_coherently_dark_in_split_layouts(self):
        preset = self.env.ref("auth_branding.preset_dark_elegance")
        preset.apply_preset(self.config.id)
        self.config.template = "sidebar"

        self.assertEqual(self.config.dark_mode, "on")
        self.assertTrue(self.config.glassmorphism)
        self.assertEqual(self.config.card_background_color, "#111827")
        self.assertEqual(self.config.text_color, "#F8FAFC")

    def test_create_custom_preset_from_config(self):
        self.config.primary_color = "#123456"
        preset_id = self.env["auth.branding.preset"].create_from_config(
            self.config.id, "My Company Theme"
        )
        preset = self.env["auth.branding.preset"].browse(preset_id)
        self.assertFalse(preset.is_system)
        self.assertEqual(preset.company_id, self.config.company_id)
        self.assertEqual(preset.primary_color, "#123456")

    def test_system_preset_is_protected(self):
        # The superuser may update built-in presets (data loading), managers may not.
        manager = new_test_user(
            self.env,
            login="auth_branding_manager",
            groups="auth_branding.group_auth_branding_manager",
        )
        system_preset = self.system_preset.with_user(manager)
        with self.assertRaises(UserError):
            system_preset.write({"name": "Changed"})
        with self.assertRaises(UserError):
            system_preset.unlink()

    def test_custom_preset_can_be_deleted(self):
        preset_id = self.env["auth.branding.preset"].create_from_config(
            self.config.id, "Disposable Theme"
        )
        preset = self.env["auth.branding.preset"].browse(preset_id)
        preset.unlink()
        self.assertFalse(preset.exists())

    def test_preset_color_validation(self):
        with self.assertRaises(ValidationError), self.env.cr.savepoint():
            self.env["auth.branding.preset"].create(
                {"name": "Unsafe", "primary_color": "red; color: black"}
            )
