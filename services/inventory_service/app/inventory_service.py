import os
from uuid import uuid4

from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from models import (
    Inventory,
    InventoryReservation,
    InventoryStockMovement,
)

LOW_STOCK_THRESHOLD = int(os.getenv("LOW_STOCK_THRESHOLD", "10"))


class InventoryManager:

    def _record_stock_movement(
        self,
        db: Session,
        product_id: str,
        movement_type: str,
        quantity_change: int,
        previous_quantity: int,
        new_quantity: int,
    ):
        """Add stock movement history to the current transaction."""

        movement = InventoryStockMovement(
            movement_id=str(uuid4()),
            product_id=product_id,
            movement_type=movement_type,
            quantity_change=quantity_change,
            previous_quantity=previous_quantity,
            new_quantity=new_quantity,
        )

        # Keep movement insertion separate from existing db.add() calls.
        db.add_all([movement])

    def add_inventory_item(
        self,
        db: Session,
        product_id: str,
        quantity: int,
    ):
        product_id = product_id.strip()

        if not product_id:
            raise ValueError("Product ID is required")

        if len(product_id) > 100:
            raise ValueError("Product ID cannot exceed 100 characters")

        if quantity < 0:
            raise ValueError("Quantity cannot be negative")

        if db.get(Inventory, product_id) is not None:
            raise ValueError("Product already exists")

        inventory = Inventory(
            product_id=product_id,
            quantity=quantity,
        )

        try:
            db.add(inventory)

            self._record_stock_movement(
                db=db,
                product_id=product_id,
                movement_type="ADDED",
                quantity_change=quantity,
                previous_quantity=0,
                new_quantity=quantity,
            )

            db.commit()
            db.refresh(inventory)

        except IntegrityError:
            db.rollback()
            raise ValueError("Product already exists")

        except Exception:
            db.rollback()
            raise

        return {
            "product_id": inventory.product_id,
            "quantity": inventory.quantity,
        }

    def adjust_stock(
        self,
        db: Session,
        product_id: str,
        adjustment: int,
    ):
        if adjustment == 0:
            raise ValueError("Stock adjustment cannot be zero")

        inventory = db.get(Inventory, product_id)

        if inventory is None:
            raise ValueError("Product not found")

        statement = (
            update(Inventory)
            .where(
                Inventory.product_id == product_id,
                Inventory.quantity + adjustment >= 0,
            )
            .values(
                quantity=Inventory.quantity + adjustment,
            )
        )

        try:
            result = db.execute(statement)

            if result.rowcount == 0:
                db.rollback()
                raise ValueError("Insufficient stock for this adjustment")

            # Refresh the existing ORM object to obtain the new quantity.
            db.refresh(inventory)

            new_quantity = inventory.quantity
            previous_quantity = new_quantity - adjustment

            self._record_stock_movement(
                db=db,
                product_id=product_id,
                movement_type="ADJUSTED",
                quantity_change=adjustment,
                previous_quantity=previous_quantity,
                new_quantity=new_quantity,
            )

            db.commit()

        except ValueError:
            raise

        except Exception:
            db.rollback()
            raise

        return {
            "product_id": inventory.product_id,
            "quantity": inventory.quantity,
        }

    def check_stock(
        self,
        db: Session,
        product_id: str,
        quantity: int,
    ):
        if quantity <= 0:
            raise ValueError("Quantity must be greater than zero")

        inventory = db.get(
            Inventory,
            product_id,
        )

        available_quantity = inventory.quantity if inventory is not None else 0

        return {
            "product_id": product_id,
            "available_quantity": available_quantity,
            "available": available_quantity >= quantity,
        }

    def list_inventory(self, db: Session):
        items = db.query(Inventory).order_by(Inventory.product_id.asc()).all()

        total_quantity = sum(item.quantity for item in items)

        low_stock_items = [
            item for item in items if 0 < item.quantity <= LOW_STOCK_THRESHOLD
        ]

        out_of_stock_items = [item for item in items if item.quantity == 0]

        return {
            "items": [
                {
                    "product_id": item.product_id,
                    "quantity": item.quantity,
                }
                for item in items
            ],
            "total_items": len(items),
            "total_quantity": total_quantity,
            "low_stock_items": len(low_stock_items),
            "out_of_stock_items": len(out_of_stock_items),
            "low_stock_threshold": LOW_STOCK_THRESHOLD,
        }

    def reserve_stock(
        self,
        db: Session,
        product_id: str,
        quantity: int,
        reservation_id: str,
    ):
        if not reservation_id:
            raise ValueError("Reservation ID is required")

        if quantity <= 0:
            raise ValueError("Quantity must be greater than zero")

        existing = db.get(
            InventoryReservation,
            reservation_id,
        )

        if existing is not None:
            if existing.product_id != product_id or existing.quantity != quantity:
                raise ValueError("Reservation ID already exists with different details")

            inventory = db.get(
                Inventory,
                product_id,
            )

            return {
                "product_id": product_id,
                "remaining_quantity": (
                    inventory.quantity if inventory is not None else 0
                ),
                "reserved": existing.status == "RESERVED",
            }

        reservation = InventoryReservation(
            reservation_id=reservation_id,
            product_id=product_id,
            quantity=quantity,
            status="RESERVED",
        )

        try:
            db.add(reservation)

            # Flush protects against concurrent duplicate reservation IDs.
            db.flush()

            statement = (
                update(Inventory)
                .where(
                    Inventory.product_id == product_id,
                    Inventory.quantity >= quantity,
                )
                .values(
                    quantity=Inventory.quantity - quantity,
                )
            )

            result = db.execute(statement)

            if result.rowcount == 0:
                db.rollback()

                inventory = db.get(
                    Inventory,
                    product_id,
                )

                return {
                    "product_id": product_id,
                    "remaining_quantity": (
                        inventory.quantity if inventory is not None else 0
                    ),
                    "reserved": False,
                }

            # Retrieve the updated quantity inside this transaction.
            inventory = db.get(
                Inventory,
                product_id,
            )

            new_quantity = inventory.quantity
            previous_quantity = new_quantity + quantity

            self._record_stock_movement(
                db=db,
                product_id=product_id,
                movement_type="RESERVED",
                quantity_change=-quantity,
                previous_quantity=previous_quantity,
                new_quantity=new_quantity,
            )

            db.commit()

        except IntegrityError:
            # Another request may have created this reservation ID.
            db.rollback()

            existing = db.get(
                InventoryReservation,
                reservation_id,
            )

            if existing is None:
                raise

            if existing.product_id != product_id or existing.quantity != quantity:
                raise ValueError("Reservation ID already exists with different details")

            inventory = db.get(
                Inventory,
                product_id,
            )

            return {
                "product_id": product_id,
                "remaining_quantity": (
                    inventory.quantity if inventory is not None else 0
                ),
                "reserved": existing.status == "RESERVED",
            }

        except Exception:
            db.rollback()
            raise

        return {
            "product_id": product_id,
            "remaining_quantity": inventory.quantity,
            "reserved": True,
        }

    def release_stock(
        self,
        db: Session,
        product_id: str,
        quantity: int,
        reservation_id: str,
    ):
        if not reservation_id:
            raise ValueError("Reservation ID is required")

        if quantity <= 0:
            raise ValueError("Quantity must be greater than zero")

        reservation = db.get(
            InventoryReservation,
            reservation_id,
        )

        if reservation is None:
            return {
                "product_id": product_id,
                "remaining_quantity": 0,
                "released": False,
            }

        if reservation.product_id != product_id or reservation.quantity != quantity:
            raise ValueError("Reservation details do not match")

        # Repeated releases must never restore stock twice.
        if reservation.status == "RELEASED":
            inventory = db.get(
                Inventory,
                product_id,
            )

            return {
                "product_id": product_id,
                "remaining_quantity": (
                    inventory.quantity if inventory is not None else 0
                ),
                "released": True,
            }

        reservation_update = (
            update(InventoryReservation)
            .where(
                InventoryReservation.reservation_id == reservation_id,
                InventoryReservation.status == "RESERVED",
            )
            .values(
                status="RELEASED",
            )
        )

        try:
            reservation_result = db.execute(reservation_update)

            if reservation_result.rowcount == 0:
                db.rollback()

                existing = db.get(
                    InventoryReservation,
                    reservation_id,
                )

                if (
                    existing is not None
                    and existing.product_id == product_id
                    and existing.quantity == quantity
                    and existing.status == "RELEASED"
                ):
                    inventory = db.get(
                        Inventory,
                        product_id,
                    )

                    return {
                        "product_id": product_id,
                        "remaining_quantity": (
                            inventory.quantity if inventory is not None else 0
                        ),
                        "released": True,
                    }

                return {
                    "product_id": product_id,
                    "remaining_quantity": 0,
                    "released": False,
                }

            inventory_update = (
                update(Inventory)
                .where(
                    Inventory.product_id == product_id,
                )
                .values(
                    quantity=Inventory.quantity + quantity,
                )
            )

            inventory_result = db.execute(inventory_update)

            if inventory_result.rowcount == 0:
                db.rollback()

                return {
                    "product_id": product_id,
                    "remaining_quantity": 0,
                    "released": False,
                }

            # Read the updated quantity before committing the transaction.
            inventory = db.get(
                Inventory,
                product_id,
            )

            new_quantity = inventory.quantity
            previous_quantity = new_quantity - quantity

            self._record_stock_movement(
                db=db,
                product_id=product_id,
                movement_type="RELEASED",
                quantity_change=quantity,
                previous_quantity=previous_quantity,
                new_quantity=new_quantity,
            )

            db.commit()

        except Exception:
            db.rollback()
            raise

        return {
            "product_id": product_id,
            "remaining_quantity": inventory.quantity,
            "released": True,
        }
