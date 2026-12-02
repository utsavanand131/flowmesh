from sqlalchemy import (
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from database import Base


class Inventory(Base):
    __tablename__ = "inventory"

    product_id: Mapped[str] = mapped_column(
        String(100),
        primary_key=True,
    )

    quantity: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )


class InventoryReservation(Base):
    __tablename__ = "inventory_reservations"

    reservation_id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
    )

    product_id: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
        index=True,
    )

    quantity: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="RESERVED",
    )


class InventoryStockMovement(Base):
    __tablename__ = "inventory_stock_movements"

    movement_id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
    )

    product_id: Mapped[str] = mapped_column(
        String(100),
        ForeignKey("inventory.product_id", ondelete="RESTRICT"),
        nullable=False,
    )

    movement_type: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
    )

    quantity_change: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    previous_quantity: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    new_quantity: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    created_at: Mapped[DateTime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    __table_args__ = (
        Index(
            "ix_inventory_stock_movements_product_created",
            "product_id",
            "created_at",
        ),
        Index(
            "ix_inventory_stock_movements_created",
            "created_at",
        ),
    )
