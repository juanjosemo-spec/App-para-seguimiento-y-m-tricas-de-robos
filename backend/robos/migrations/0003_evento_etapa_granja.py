from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("robos", "0002_quitar_seguro_denuncia_estado"),
    ]

    operations = [
        migrations.AddField(
            model_name="evento",
            name="etapa_granja",
            field=models.CharField(
                choices=[("construccion", "En construcción"), ("operativa", "Operativa")],
                default="construccion",
                help_text="Etapa de la minigranja el día del robo.",
                max_length=20,
                verbose_name="etapa de la granja",
            ),
            preserve_default=False,
        ),
    ]
