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
import { StaffRole } from '@autonex/shared';
import { AuthenticatedPrincipal, CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  CreateRecipeDto,
  DeductOrderStockDto,
  RecipeQueryDto,
  ReverseOrderStockDto,
  UpdateRecipeDto,
} from './dto/recipe.dto';
import { RecipesService } from './recipes.service';

@Controller('recipes')
export class RecipesController {
  constructor(private readonly recipesService: RecipesService) {}

  @Get('dashboard')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.RECIPE_COST_READ)
  getDashboardOverview(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.recipesService.getDashboardOverview(user.tenantId!, user.outletId!);
  }

  @Get()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.RECIPE_READ)
  listRecipes(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: RecipeQueryDto,
  ) {
    return this.recipesService.listRecipes(user.tenantId!, user.outletId!, query);
  }

  @Get('by-menu-item/:menuItemId')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.RECIPE_READ)
  getRecipeByMenuItem(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('menuItemId', ParseUUIDPipe) menuItemId: string,
  ) {
    return this.recipesService.getRecipeByMenuItem(user.tenantId!, user.outletId!, menuItemId);
  }

  @Get('consumption/preview/:orderId')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.RECIPE_READ)
  previewOrderConsumption(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    return this.recipesService.previewOrderConsumption(user.tenantId!, user.outletId!, orderId);
  }

  @Post('consumption/deduct')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.RECIPE_MANAGE)
  deductOrderStock(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() dto: DeductOrderStockDto,
  ) {
    return this.recipesService.deductOrderStock(
      user.tenantId!,
      user.outletId!,
      dto.orderId,
      user.membershipId,
    );
  }

  @Post('consumption/reverse')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.RECIPE_MANAGE)
  reverseOrderStockDeduction(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() dto: ReverseOrderStockDto,
  ) {
    return this.recipesService.reverseOrderStockDeduction(
      user.tenantId!,
      user.outletId!,
      dto.orderId,
      dto.reason,
      user.membershipId,
    );
  }

  @Get(':id/history')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.RECIPE_READ)
  getRecipeHistory(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.recipesService.getRecipeHistory(user.tenantId!, id);
  }

  @Get(':id')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.RECIPE_READ)
  getRecipeById(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.recipesService.getRecipeById(user.tenantId!, user.outletId!, id);
  }

  @Post()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.RECIPE_MANAGE)
  createRecipe(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() dto: CreateRecipeDto,
  ) {
    return this.recipesService.createRecipe(
      user.tenantId!,
      user.outletId!,
      dto,
      user.membershipId,
    );
  }

  @Patch(':id')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.RECIPE_MANAGE)
  updateRecipe(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRecipeDto,
  ) {
    return this.recipesService.updateRecipe(
      user.tenantId!,
      user.outletId!,
      id,
      dto,
      user.membershipId,
    );
  }

  @Delete(':id')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.RECIPE_MANAGE)
  deleteRecipe(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.recipesService.deleteRecipe(user.tenantId!, id);
  }
}

