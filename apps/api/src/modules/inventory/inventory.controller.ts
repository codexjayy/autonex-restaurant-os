import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Permissions } from '@autonex/permissions';
import { StaffRole, StockMovementType } from '@autonex/shared';
import { AuthenticatedPrincipal, CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  AdjustStockDto,
  CompleteStockTransferDto,
  CreateInventoryCategoryDto,
  CreateInventoryItemDto,
  CreateStockTransferDto,
  InventoryQueryDto,
  ReceiveStockDto,
  RecordWastageDto,
  UpdateInventoryCategoryDto,
  UpdateInventoryItemDto,
} from './dto/inventory.dto';
import { InventoryService } from './inventory.service';

@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get('dashboard')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.INVENTORY_READ)
  getDashboard(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.inventoryService.getInventoryDashboard(user.tenantId!, user.outletId!);
  }

  // ==========================================================================
  // CATEGORIES
  // ==========================================================================

  @Get('categories')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.INVENTORY_READ)
  listCategories(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.inventoryService.listCategories(user.tenantId!);
  }

  @Post('categories')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.INVENTORY_MANAGE)
  createCategory(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() dto: CreateInventoryCategoryDto,
  ) {
    return this.inventoryService.createCategory(user.tenantId!, dto);
  }

  @Patch('categories/:id')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.INVENTORY_MANAGE)
  updateCategory(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateInventoryCategoryDto,
  ) {
    return this.inventoryService.updateCategory(user.tenantId!, id, dto);
  }

  @Delete('categories/:id')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.INVENTORY_MANAGE)
  deleteCategory(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.inventoryService.deleteCategory(user.tenantId!, id);
  }

  // ==========================================================================
  // ITEMS
  // ==========================================================================

  @Get('items')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.INVENTORY_READ)
  listItems(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: InventoryQueryDto,
  ) {
    return this.inventoryService.listItems(user.tenantId!, user.outletId!, query);
  }

  @Get('items/:id')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.INVENTORY_READ)
  getItemById(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.inventoryService.getItemById(user.tenantId!, user.outletId!, id);
  }

  @Post('items')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.INVENTORY_MANAGE)
  createItem(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() dto: CreateInventoryItemDto,
  ) {
    return this.inventoryService.createItem(
      user.tenantId!,
      user.outletId!,
      dto,
      user.membershipId,
    );
  }

  @Patch('items/:id')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.INVENTORY_MANAGE)
  updateItem(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateInventoryItemDto,
  ) {
    return this.inventoryService.updateItem(user.tenantId!, id, dto);
  }

  @Delete('items/:id')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.INVENTORY_MANAGE)
  deleteItem(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.inventoryService.deleteItem(user.tenantId!, id);
  }

  // ==========================================================================
  // STOCK OPERATIONS
  // ==========================================================================

  @Post('receive')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.INVENTORY_MANAGE)
  receiveStock(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() dto: ReceiveStockDto,
  ) {
    return this.inventoryService.receiveStock(
      user.tenantId!,
      user.outletId!,
      dto,
      user.membershipId,
    );
  }

  @Post('adjust')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.INVENTORY_MANAGE)
  adjustStock(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() dto: AdjustStockDto,
  ) {
    return this.inventoryService.adjustStock(
      user.tenantId!,
      user.outletId!,
      dto,
      user.membershipId,
    );
  }

  @Post('wastage')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.INVENTORY_MANAGE)
  recordWastage(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() dto: RecordWastageDto,
  ) {
    return this.inventoryService.recordWastage(
      user.tenantId!,
      user.outletId!,
      dto,
      user.membershipId,
    );
  }

  // ==========================================================================
  // TRANSFERS
  // ==========================================================================

  @Get('transfers')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.INVENTORY_READ)
  listTransfers(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.inventoryService.listStockTransfers(user.tenantId!, user.outletId!);
  }

  @Post('transfers')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.INVENTORY_TRANSFER)
  createTransfer(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() dto: CreateStockTransferDto,
  ) {
    return this.inventoryService.createStockTransfer(
      user.tenantId!,
      user.outletId!,
      dto,
      user.membershipId!,
    );
  }

  @Post('transfers/:id/complete')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.INVENTORY_TRANSFER)
  completeTransfer(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CompleteStockTransferDto,
  ) {
    return this.inventoryService.completeStockTransfer(
      user.tenantId!,
      user.outletId!,
      id,
      dto,
      user.membershipId,
    );
  }

  // ==========================================================================
  // MOVEMENTS AUDIT LEDGER
  // ==========================================================================

  @Get('movements')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.INVENTORY_READ)
  listMovements(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query('inventoryItemId') inventoryItemId?: string,
    @Query('movementType') movementType?: StockMovementType,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.inventoryService.listStockMovements(user.tenantId!, user.outletId!, {
      inventoryItemId: inventoryItemId || undefined,
      movementType: movementType || undefined,
      limit: limit ? Number(limit) : 50,
      offset: offset ? Number(offset) : 0,
    });
  }
}

