from concurrent import futures
from datetime import datetime, timedelta, timezone

import grpc
from sqlalchemy import case, func
from sqlalchemy.exc import SQLAlchemyError

from . import inventory_pb2
from . import inventory_pb2_grpc

from database import SessionLocal
from inventory_service import InventoryManager
from models import InventoryStockMovement

inventory_manager = InventoryManager()


class InventoryService(inventory_pb2_grpc.InventoryServiceServicer):

    def ListInventory(self, request, context):
        db = SessionLocal()

        try:
            result = inventory_manager.list_inventory(db=db)

            return inventory_pb2.ListInventoryResponse(
                items=[
                    inventory_pb2.InventoryItem(
                        product_id=item["product_id"],
                        quantity=item["quantity"],
                    )
                    for item in result["items"]
                ],
                total_items=result["total_items"],
                total_quantity=result["total_quantity"],
                low_stock_items=result["low_stock_items"],
                out_of_stock_items=result["out_of_stock_items"],
                low_stock_threshold=result["low_stock_threshold"],
            )

        except SQLAlchemyError:
            db.rollback()
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details("Failed to retrieve inventory")
            return inventory_pb2.ListInventoryResponse()

        except Exception as error:
            db.rollback()
            print("List inventory error:", error)
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details("Failed to retrieve inventory")
            return inventory_pb2.ListInventoryResponse()

        finally:
            db.close()

    def CheckStock(self, request, context):
        db = SessionLocal()

        try:
            result = inventory_manager.check_stock(
                db=db,
                product_id=request.product_id,
                quantity=request.quantity,
            )

            return inventory_pb2.CheckStockResponse(
                product_id=result["product_id"],
                available_quantity=result["available_quantity"],
                available=result["available"],
            )

        except ValueError as error:
            db.rollback()
            context.set_code(grpc.StatusCode.INVALID_ARGUMENT)
            context.set_details(str(error))
            return inventory_pb2.CheckStockResponse()

        except SQLAlchemyError:
            db.rollback()
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details("Failed to check inventory")
            return inventory_pb2.CheckStockResponse()

        except Exception as error:
            db.rollback()
            print("Check stock error:", error)
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details("Failed to check inventory")
            return inventory_pb2.CheckStockResponse()

        finally:
            db.close()

    def ReserveStock(self, request, context):
        db = SessionLocal()

        try:
            result = inventory_manager.reserve_stock(
                db=db,
                product_id=request.product_id,
                quantity=request.quantity,
                reservation_id=request.reservation_id,
            )

            if not result["reserved"]:
                context.set_code(grpc.StatusCode.FAILED_PRECONDITION)
                context.set_details("Insufficient inventory")

                return inventory_pb2.ReserveStockResponse(
                    product_id=result["product_id"],
                    remaining_quantity=result["remaining_quantity"],
                    reserved=False,
                )

            return inventory_pb2.ReserveStockResponse(
                product_id=result["product_id"],
                remaining_quantity=result["remaining_quantity"],
                reserved=True,
            )

        except ValueError as error:
            db.rollback()
            context.set_code(grpc.StatusCode.INVALID_ARGUMENT)
            context.set_details(str(error))
            return inventory_pb2.ReserveStockResponse()

        except SQLAlchemyError:
            db.rollback()
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details("Failed to reserve inventory")
            return inventory_pb2.ReserveStockResponse()

        except Exception as error:
            db.rollback()
            print("Reserve stock error:", error)
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details("Failed to reserve inventory")
            return inventory_pb2.ReserveStockResponse()

        finally:
            db.close()

    def ReleaseStock(self, request, context):
        db = SessionLocal()

        try:
            result = inventory_manager.release_stock(
                db=db,
                product_id=request.product_id,
                quantity=request.quantity,
                reservation_id=request.reservation_id,
            )

            if not result["released"]:
                context.set_code(grpc.StatusCode.NOT_FOUND)
                context.set_details(
                    "Reservation not found or inventory product missing"
                )

                return inventory_pb2.ReleaseStockResponse(
                    product_id=result["product_id"],
                    remaining_quantity=result["remaining_quantity"],
                    released=False,
                )

            return inventory_pb2.ReleaseStockResponse(
                product_id=result["product_id"],
                remaining_quantity=result["remaining_quantity"],
                released=True,
            )

        except ValueError as error:
            db.rollback()
            context.set_code(grpc.StatusCode.INVALID_ARGUMENT)
            context.set_details(str(error))
            return inventory_pb2.ReleaseStockResponse()

        except SQLAlchemyError:
            db.rollback()
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details("Failed to release inventory")
            return inventory_pb2.ReleaseStockResponse()

        except Exception as error:
            db.rollback()
            print("Release stock error:", error)
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details("Failed to release inventory")
            return inventory_pb2.ReleaseStockResponse()

        finally:
            db.close()

    def AddInventoryItem(self, request, context):
        db = SessionLocal()

        try:
            result = inventory_manager.add_inventory_item(
                db=db,
                product_id=request.product_id,
                quantity=request.quantity,
            )

            return inventory_pb2.AddInventoryItemResponse(
                product_id=result["product_id"],
                quantity=result["quantity"],
            )

        except ValueError as error:
            db.rollback()

            message = str(error)

            if message == "Product already exists":
                context.set_code(grpc.StatusCode.ALREADY_EXISTS)
            else:
                context.set_code(grpc.StatusCode.INVALID_ARGUMENT)

            context.set_details(message)
            return inventory_pb2.AddInventoryItemResponse()

        except SQLAlchemyError as error:
            db.rollback()
            print("Add inventory item database error:", error)
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details("Failed to add inventory item")
            return inventory_pb2.AddInventoryItemResponse()

        except Exception as error:
            db.rollback()
            print("Add inventory item error:", error)
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details("Failed to add inventory item")
            return inventory_pb2.AddInventoryItemResponse()

        finally:
            db.close()

    def AdjustStock(self, request, context):
        db = SessionLocal()

        try:
            result = inventory_manager.adjust_stock(
                db=db,
                product_id=request.product_id,
                adjustment=request.adjustment,
            )

            return inventory_pb2.AdjustStockResponse(
                product_id=result["product_id"],
                quantity=result["quantity"],
            )

        except ValueError as error:
            db.rollback()

            message = str(error)

            if message == "Product not found":
                context.set_code(grpc.StatusCode.NOT_FOUND)
            elif message == "Insufficient stock for this adjustment":
                context.set_code(grpc.StatusCode.FAILED_PRECONDITION)
            else:
                context.set_code(grpc.StatusCode.INVALID_ARGUMENT)

            context.set_details(message)
            return inventory_pb2.AdjustStockResponse()

        except SQLAlchemyError as error:
            db.rollback()
            print("Adjust stock database error:", error)
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details("Failed to adjust stock")
            return inventory_pb2.AdjustStockResponse()

        except Exception as error:
            db.rollback()
            print("Adjust stock error:", error)
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details("Failed to adjust stock")
            return inventory_pb2.AdjustStockResponse()

        finally:
            db.close()

    # -------------------------
    # Inventory Analytics
    # -------------------------

    def GetInventoryAnalytics(self, request, context):
        db = SessionLocal()

        try:
            # Default to 7 days.
            days = request.days if request.days != 0 else 7

            if days not in (7, 14, 30):
                context.set_code(grpc.StatusCode.INVALID_ARGUMENT)
                context.set_details("Analytics period must be 7, 14, or 30 days")
                return inventory_pb2.GetInventoryAnalyticsResponse()

            # Current inventory overview.
            inventory_result = inventory_manager.list_inventory(db=db)

            # Calculate the selected UTC calendar period.
            today = datetime.now(timezone.utc).date()
            start_date = today - timedelta(days=days - 1)

            start_time = datetime.combine(
                start_date,
                datetime.min.time(),
                tzinfo=timezone.utc,
            )

            movement_day = func.date_trunc(
                "day",
                InventoryStockMovement.created_at,
            )

            # Aggregate stock movements by day.
            daily_rows = (
                db.query(
                    movement_day.label("day"),
                    func.coalesce(
                        func.sum(
                            case(
                                (
                                    InventoryStockMovement.movement_type == "ADDED",
                                    InventoryStockMovement.quantity_change,
                                ),
                                else_=0,
                            )
                        ),
                        0,
                    ).label("added_quantity"),
                    func.coalesce(
                        func.sum(
                            case(
                                (
                                    InventoryStockMovement.movement_type == "ADJUSTED",
                                    func.abs(InventoryStockMovement.quantity_change),
                                ),
                                else_=0,
                            )
                        ),
                        0,
                    ).label("adjusted_quantity"),
                    func.coalesce(
                        func.sum(
                            case(
                                (
                                    InventoryStockMovement.movement_type == "RESERVED",
                                    -InventoryStockMovement.quantity_change,
                                ),
                                else_=0,
                            )
                        ),
                        0,
                    ).label("reserved_quantity"),
                    func.coalesce(
                        func.sum(
                            case(
                                (
                                    InventoryStockMovement.movement_type == "RELEASED",
                                    InventoryStockMovement.quantity_change,
                                ),
                                else_=0,
                            )
                        ),
                        0,
                    ).label("released_quantity"),
                    func.count(InventoryStockMovement.movement_id).label(
                        "movement_count"
                    ),
                )
                .filter(InventoryStockMovement.created_at >= start_time)
                .group_by(movement_day)
                .order_by(movement_day)
                .all()
            )

            # Index database results by calendar date.
            rows_by_date = {}

            for row in daily_rows:
                row_date = row.day.date() if isinstance(row.day, datetime) else row.day

                rows_by_date[row_date] = row

            daily_movements = []

            total_added = 0
            total_adjusted = 0
            total_reserved = 0
            total_released = 0
            total_movements = 0

            # Include days with zero activity as well.
            for offset in range(days):
                current_date = start_date + timedelta(days=offset)
                row = rows_by_date.get(current_date)

                added = int(row.added_quantity) if row else 0
                adjusted = int(row.adjusted_quantity) if row else 0
                reserved = int(row.reserved_quantity) if row else 0
                released = int(row.released_quantity) if row else 0
                movement_count = int(row.movement_count) if row else 0

                daily_movements.append(
                    inventory_pb2.DailyInventoryMovement(
                        date=current_date.isoformat(),
                        added_quantity=added,
                        adjusted_quantity=adjusted,
                        reserved_quantity=reserved,
                        released_quantity=released,
                        movement_count=movement_count,
                    )
                )

                total_added += added
                total_adjusted += adjusted
                total_reserved += reserved
                total_released += released
                total_movements += movement_count

            return inventory_pb2.GetInventoryAnalyticsResponse(
                total_items=inventory_result["total_items"],
                total_quantity=inventory_result["total_quantity"],
                low_stock_items=inventory_result["low_stock_items"],
                out_of_stock_items=inventory_result["out_of_stock_items"],
                low_stock_threshold=inventory_result["low_stock_threshold"],
                stock_added=total_added,
                stock_adjusted=total_adjusted,
                stock_reserved=total_reserved,
                stock_released=total_released,
                total_movements=total_movements,
                daily_movements=daily_movements,
            )

        except SQLAlchemyError as error:
            db.rollback()
            print("Inventory analytics database error:", error)

            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details("Failed to retrieve inventory analytics")

            return inventory_pb2.GetInventoryAnalyticsResponse()

        except Exception as error:
            db.rollback()
            print("Inventory analytics error:", error)

            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details("Failed to retrieve inventory analytics")

            return inventory_pb2.GetInventoryAnalyticsResponse()

        finally:
            db.close()


def serve():
    server = grpc.server(futures.ThreadPoolExecutor(max_workers=10))

    inventory_pb2_grpc.add_InventoryServiceServicer_to_server(
        InventoryService(),
        server,
    )

    server.add_insecure_port("[::]:50052")
    server.start()

    print("FlowMesh Inventory Service gRPC server running on port 50052")

    server.wait_for_termination()


if __name__ == "__main__":
    serve()
