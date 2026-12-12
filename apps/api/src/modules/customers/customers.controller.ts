import { Permissions } from '@autonex/permissions';
import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { StaffRole } from '@autonex/shared';
import {
  AuthenticatedPrincipal,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CustomersService } from './customers.service';
import {
  AdjustLoyaltyPointsDto,
  CreateCustomerDto,
  CustomerQueryDto,
  UpdateConsentDto,
  UpdateCustomerDto,
} from './dto/customer.dto';
import { CreateCouponDto, UpdateCouponDto, ValidateCouponDto } from './dto/coupon.dto';
import { FeedbackQueryDto } from './dto/feedback.dto';
import { UpdateLoyaltyConfigDto } from './dto/loyalty-config.dto';

@Controller('customers')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  // ==========================================================================
  // CUSTOMER PROFILES & CRM
  // ==========================================================================

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @RequirePermissions(Permissions.CUSTOMER_READ)
  @Post()
  findOrCreateCustomer(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: CreateCustomerDto,
  ) {
    return this.customersService.findOrCreateCustomer(principal, dto);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @RequirePermissions(Permissions.CUSTOMER_READ)
  @Get()
  listCustomers(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: CustomerQueryDto,
  ) {
    return this.customersService.listCustomers(principal, query);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.CUSTOMER_READ)
  @Get('metrics')
  getDashboardMetrics(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query('outletId') outletId?: string,
  ) {
    return this.customersService.getDashboardMetrics(principal, outletId);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @RequirePermissions(Permissions.CUSTOMER_READ)
  @Get(':id')
  getCustomerProfile(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.customersService.getCustomerProfile(principal, id);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.CUSTOMER_MANAGE)
  @Patch(':id')
  updateCustomerProfile(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCustomerDto,
  ) {
    return this.customersService.updateCustomerProfile(principal, id, dto);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.CUSTOMER_MANAGE)
  @Patch(':id/consent')
  updateCustomerConsent(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateConsentDto,
  ) {
    return this.customersService.updateCustomerConsent(principal, id, dto);
  }

  // ==========================================================================
  // ORDER HISTORY & REPEAT ORDERS
  // ==========================================================================

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @RequirePermissions(Permissions.CUSTOMER_READ)
  @Get(':id/orders')
  getCustomerOrderHistory(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.customersService.getCustomerOrderHistory(principal, id);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @RequirePermissions(Permissions.CUSTOMER_READ)
  @Get(':id/orders/:billId/repeat')
  getCustomerRepeatOrderItems(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('billId', ParseUUIDPipe) billId: string,
  ) {
    return this.customersService.getCustomerRepeatOrderItems(principal, id, billId);
  }

  // ==========================================================================
  // LOYALTY POINTS & CONFIGURATION
  // ==========================================================================

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.LOYALTY_READ)
  @Get('loyalty/config')
  getLoyaltyConfig(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.customersService.getLoyaltyConfig(principal);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.LOYALTY_MANAGE)
  @Patch('loyalty/config')
  updateLoyaltyConfig(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: UpdateLoyaltyConfigDto,
  ) {
    return this.customersService.updateLoyaltyConfig(principal, dto);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.LOYALTY_READ)
  @Get(':id/loyalty/ledger')
  getLoyaltyLedger(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.customersService.getLoyaltyLedger(principal, id);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.LOYALTY_MANAGE)
  @Post(':id/loyalty/adjust')
  adjustLoyaltyPoints(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdjustLoyaltyPointsDto,
  ) {
    return this.customersService.adjustLoyaltyPoints(principal, id, dto);
  }

  // ==========================================================================
  // COUPONS & OFFERS
  // ==========================================================================

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.CUSTOMER_MANAGE)
  @Post('coupons')
  createCoupon(@CurrentUser() principal: AuthenticatedPrincipal, @Body() dto: CreateCouponDto) {
    return this.customersService.createCoupon(principal, dto);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.CUSTOMER_READ)
  @Get('coupons/list')
  listCoupons(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query('outletId') outletId?: string,
  ) {
    return this.customersService.listCoupons(principal, outletId);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.CUSTOMER_MANAGE)
  @Patch('coupons/:id')
  updateCoupon(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCouponDto,
  ) {
    return this.customersService.updateCoupon(principal, id, dto);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.CUSTOMER_READ)
  @Post('coupons/validate')
  validateCoupon(@CurrentUser() principal: AuthenticatedPrincipal, @Body() dto: ValidateCouponDto) {
    return this.customersService.validateCoupon(principal, dto);
  }

  // ==========================================================================
  // FEEDBACK
  // ==========================================================================

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.FEEDBACK_READ)
  @Get('feedback/list')
  listFeedback(@CurrentUser() principal: AuthenticatedPrincipal, @Query() query: FeedbackQueryDto) {
    return this.customersService.listFeedback(principal, query);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.FEEDBACK_READ)
  @Get('feedback/summary')
  getFeedbackSummary(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query('outletId') outletId?: string,
  ) {
    return this.customersService.getFeedbackSummary(principal, outletId);
  }
}
