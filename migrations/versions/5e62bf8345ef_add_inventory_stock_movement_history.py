"""add inventory stock movement history

Revision ID: 5e62bf8345ef
Revises: ebb6498989ab
Create Date: 2026-12-02 16:31:49.901105

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "5e62bf8345ef"
down_revision: Union[str, Sequence[str], None] = "ebb6498989ab"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create inventory stock movement history."""

    op.create_table(
        "inventory_stock_movements",
        sa.Column(
            "movement_id",
            sa.String(length=36),
            nullable=False,
        ),
        sa.Column(
            "product_id",
            sa.String(length=100),
            nullable=False,
        ),
        sa.Column(
            "movement_type",
            sa.String(length=20),
            nullable=False,
        ),
        sa.Column(
            "quantity_change",
            sa.Integer(),
            nullable=False,
        ),
        sa.Column(
            "previous_quantity",
            sa.Integer(),
            nullable=False,
        ),
        sa.Column(
            "new_quantity",
            sa.Integer(),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["product_id"],
            ["inventory.product_id"],
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("movement_id"),
    )

    op.create_index(
        "ix_inventory_stock_movements_product_created",
        "inventory_stock_movements",
        ["product_id", "created_at"],
        unique=False,
    )

    op.create_index(
        "ix_inventory_stock_movements_created",
        "inventory_stock_movements",
        ["created_at"],
        unique=False,
    )


def downgrade() -> None:
    """Remove only inventory stock movement history."""

    op.drop_index(
        "ix_inventory_stock_movements_created",
        table_name="inventory_stock_movements",
    )

    op.drop_index(
        "ix_inventory_stock_movements_product_created",
        table_name="inventory_stock_movements",
    )

    op.drop_table("inventory_stock_movements")
