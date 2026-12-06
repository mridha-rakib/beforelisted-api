// src/services/excel.service.ts

import ExcelJS from "exceljs";

import { SYSTEM_DEFAULT_AGENT } from "@/constants/app.constants";
import { logger } from "@/middlewares/pino-logger";
import { AgentProfileRepository } from "@/modules/agent/agent.repository";
import { PreMarketRepository } from "@/modules/pre-market/pre-market.repository";
import { RenterRepository } from "@/modules/renter/renter.repository";

import { S3Service } from "./s3.service.js";

export class ExcelService {
  private static readonly EXCEL_MIME_TYPE
    = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  private static readonly CONSOLIDATED_SHEET_NAME = "All Requests";
  private static readonly REQUEST_ID_HEADER = "Request ID";
  private static readonly STATUS_HEADER = "Status";

  private s3Service: S3Service;
  private preMarketRepository: PreMarketRepository;
  private agentRepository: AgentProfileRepository;
  private renterRepository: RenterRepository;

  constructor() {
    this.s3Service = new S3Service();
    this.preMarketRepository = new PreMarketRepository();
    this.agentRepository = new AgentProfileRepository();
    this.renterRepository = new RenterRepository();
  }

  /**
   * Generate single Excel file with all registered renters and their latest
   * pre-market request state, if any.
   */
  async generateConsolidatedPreMarketExcel(): Promise<Buffer> {
    try {
      logger.info("Starting consolidated Excel generation");

      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet("All Requests", {
        pageSetup: {
          paperSize: 9,
          orientation: "landscape",
        },
      });

      const headers = [
        "Request ID",
        "Renter Name",
        "Email",
        "Phone",
        "Tag",
        "Are you looking to start a request",
        "Purchase Timeline",
        "Buyer Specialist Needed",
        "Renter Specialist Needed",
        "Move Date (From)",
        "Move Date (To)",
        "Price Min",
        "Price Max",
        "Borough",
        "Neighborhoods",
        "Bedrooms",
        "Bathrooms",
        "Unit Features",
        "Building Features",
        "Pet Policy",
        "Guarantor Required",
        "Preferences",
        "Market Scope",
        "Registration",
        "Status",
        "Shared Visibility",
        "Created Date",
        "Marketing Emails",
        "Register Date",
      ];

      // Add header row with styling
      const headerRow = worksheet.addRow(headers);

      headerRow.font = {
        bold: true,
        color: { argb: "FFFFFFFF" },
        size: 11,
      };

      headerRow.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF208094" },
      };

      headerRow.alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: true,
      };

      // Freeze header row
      worksheet.views = [
        {
          state: "frozen",
          ySplit: 1,
          activeCell: "A2",
          showGridLines: true,
        },
      ];

      // Fetch all renters with their latest request, including inactive/deleted.
      const rows = await this.renterRepository.findAllForPreMarketExcel();

      logger.info(
        { totalRows: rows.length },
        "Fetched renter/request rows for Excel",
      );

      // Add data rows
      let rowCount = 1;
      for (const row of rows) {
        const dataRow = worksheet.addRow([
          ...this.buildConsolidatedRequestRow(row),
          row.marketing_emails ?? "Active",
          row.registrationDate ? this.formatDate(row.registrationDate) : "",
        ]);

        // Alternate row colors
        if (rowCount % 2 === 0) {
          dataRow.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFF5F5F5" },
          };
        }

        // Center align registration, status, shared visibility and dates
        dataRow.getCell(24).alignment = { horizontal: "center" };
        dataRow.getCell(25).alignment = { horizontal: "center" };
        dataRow.getCell(26).alignment = { horizontal: "center" };
        dataRow.getCell(27).alignment = { horizontal: "center" };
        dataRow.getCell(28).alignment = { horizontal: "center" };

        rowCount++;
      }

      // Set column widths
      const columnWidths = [
        18, // Request ID
        15, // Renter Name
        20, // Email
        15, // Phone
        26, // Tag
        18, // Looking to Purchase
        18, // Purchase Timeline
        20, // Buyer Specialist Needed
        20, // Renter Specialist Needed
        15, // Move From
        15, // Move To
        12, // Price Min
        12, // Price Max
        15, // Borough
        25, // Neighborhoods
        10, // Bedrooms
        10, // Bathrooms
        20, // Unit Features
        20, // Building Features
        12, // Pet Policy
        15, // Guarantor
        20, // Preferences
        14, // Market Scope
        14, // Registration
        12, // Status
        16, // Shared Visibility
        15, // Created Date
        18, // Marketing Emails
        15, // Register Date
      ];

      worksheet.columns = columnWidths.map(width => ({
        width,
      }));

      if (rows.length > 0) {
        worksheet.autoFilter = {
          from: "A1",
          to: `${worksheet.getColumn(headers.length).letter}${rows.length + 1}`,
        };
      }

      const buffer = await workbook.xlsx.writeBuffer();
      const typedBuffer = buffer as unknown as Buffer;

      logger.info(
        { size: typedBuffer.length, rows: rows.length },
        "Excel buffer generated successfully",
      );

      return typedBuffer;
    }
    catch (error) {
      logger.error({ error }, "Failed to generate consolidated Excel");
      throw error;
    }
  }

  /**
   * Generate Excel with multiple sheets organized by month
   * Better for large datasets
   */
  async generateConsolidatedPreMarketExcelByMonth(): Promise<Buffer> {
    try {
      logger.info("Starting monthly consolidated Excel generation");

      const workbook = new ExcelJS.Workbook();

      const requests = await this.preMarketRepository.findAll();

      // Group requests by month
      const requestsByMonth = this.groupByMonth(requests);

      // Create sheet for each month
      for (const [monthKey, monthRequests] of requestsByMonth) {
        const worksheet = workbook.addWorksheet(monthKey, {
          pageSetup: { paperSize: 9, orientation: "landscape" },
        });

        // Add headers
        const headers = [
          "Request ID",
          "Renter Name",
          "Email",
          "Phone",
          "Tag",
          "Are you looking to start a request",
          "Purchase Timeline",
          "Buyer Specialist Needed",
          "Renter Specialist Needed",
          "Move Date (From)",
          "Move Date (To)",
          "Price Min",
          "Price Max",
          "Borough",
          "Neighborhoods",
          "Bedrooms",
          "Bathrooms",
          "Unit Features",
          "Building Features",
          "Pet Policy",
          "Guarantor Required",
          "Preferences",
          "Market Scope",
          "Registration",
          "Status",
          "Shared Visibility",
          "Created Date",
        ];

        const headerRow = worksheet.addRow(headers);
        headerRow.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
        headerRow.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FF208094" },
        };

        // Add requests for this month
        for (const request of monthRequests) {
          worksheet.addRow(this.buildConsolidatedRequestRow(request));
        }

        // Set column widths
        worksheet.columns = [
          18,
          15,
          20,
          15,
          26,
          18,
          18,
          20,
          20,
          15,
          15,
          12,
          12,
          15,
          25,
          10,
          10,
          20,
          20,
          12,
          15,
          20,
          14,
          14,
          12,
          16,
          15,
        ].map(width => ({ width }));
      }

      // Add summary sheet
      const summarySheet = workbook.addWorksheet("Summary");
      summarySheet.addRow(["Summary Statistics"]);
      summarySheet.addRow(["Total Requests", requests.length]);
      summarySheet.addRow(["Requests by Month"]);

      let _row = 4;
      for (const [monthKey, monthRequests] of requestsByMonth) {
        summarySheet.addRow([monthKey, monthRequests.length]);
        _row++;
      }

      // FIX #2: Proper Buffer conversion
      const buffer = await workbook.xlsx.writeBuffer();
      const typedBuffer = buffer as unknown as Buffer;

      logger.info({ size: typedBuffer.length }, "Monthly Excel generated");
      return typedBuffer;
    }
    catch (error) {
      logger.error({ error }, "Failed to generate monthly Excel");
      throw error;
    }
  }

  /**
   * Upload consolidated Excel to S3
   */
  async uploadConsolidatedExcel(
    buffer: Buffer,
  ): Promise<{ url: string; fileName: string; key: string }> {
    try {
      // Generate filename with date
      const date = new Date();
      const dateStr = date.toISOString().split("T")[0];
      const timestamp = Math.floor(date.getTime() / 1000);
      const fileName = `All_Renter_Requests_Report_${dateStr}_${timestamp}.xlsx`;
      const folder = "uploads/pre-market/excel/master";

      logger.info({ fileName, folder }, "Uploading consolidated Excel to S3");

      const uploaded = await this.s3Service.uploadFile(
        buffer,
        fileName,
        ExcelService.EXCEL_MIME_TYPE,
        folder,
      );

      logger.info(
        { url: uploaded.url, fileName, key: uploaded.key },
        "Consolidated Excel uploaded successfully",
      );

      return { url: uploaded.url, fileName, key: uploaded.key };
    }
    catch (error) {
      logger.error({ error }, "Failed to upload Excel to S3");
      throw error;
    }
  }

  /**
   * Update status values in the existing consolidated pre-market Excel file
   * without generating a new file.
   */
  async updateConsolidatedPreMarketStatuses(
    updates: Array<{ requestId: string; status: string }>,
  ): Promise<number> {
    const normalizedUpdates = updates
      .map(item => ({
        requestId: item.requestId?.trim(),
        status: item.status?.trim(),
      }))
      .filter(
        (
          item,
        ): item is {
          requestId: string;
          status: string;
        } => Boolean(item.requestId && item.status),
      );

    if (normalizedUpdates.length === 0) {
      return 0;
    }

    const metadata = await this.ensureConsolidatedExcelMetadataForStatusUpdates();
    if (!metadata) {
      return 0;
    }

    const key = this.resolveConsolidatedExcelKey(metadata);

    if (!key) {
      logger.warn(
        { metadata },
        "Skipped consolidated Excel status update because file key could not be resolved",
      );
      return 0;
    }

    const sourceBuffer = await this.s3Service.getFileBuffer(key);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(sourceBuffer as unknown as any);

    const worksheet
      = workbook.getWorksheet(ExcelService.CONSOLIDATED_SHEET_NAME)
        || workbook.worksheets[0];

    if (!worksheet) {
      logger.warn("Skipped consolidated Excel status update: worksheet missing");
      return 0;
    }

    const requestIdColumnIndex = this.findColumnIndexByHeader(
      worksheet,
      ExcelService.REQUEST_ID_HEADER,
    );
    const statusColumnIndex = this.findColumnIndexByHeader(
      worksheet,
      ExcelService.STATUS_HEADER,
    );

    if (!requestIdColumnIndex || !statusColumnIndex) {
      logger.warn(
        {
          requestIdHeader: ExcelService.REQUEST_ID_HEADER,
          statusHeader: ExcelService.STATUS_HEADER,
        },
        "Skipped consolidated Excel status update because required headers are missing",
      );
      return 0;
    }

    const updatesByRequestId = new Map<string, string>();
    for (const item of normalizedUpdates) {
      updatesByRequestId.set(item.requestId, item.status);
    }

    let updatedCount = 0;
    const matchedRequestIds = new Set<string>();
    for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber += 1) {
      const row = worksheet.getRow(rowNumber);
      const requestId = this.normalizeCellValue(
        row.getCell(requestIdColumnIndex).value,
      );

      if (!requestId) {
        continue;
      }

      const nextStatus = updatesByRequestId.get(requestId);
      if (!nextStatus) {
        continue;
      }

      row.getCell(statusColumnIndex).value = nextStatus;
      matchedRequestIds.add(requestId);
      updatedCount += 1;
    }

    const missingRequestIds = Array.from(updatesByRequestId.keys()).filter(
      requestId => !matchedRequestIds.has(requestId),
    );
    let appendedCount = 0;

    if (missingRequestIds.length > 0) {
      const rowWidth = Math.max(
        worksheet.getRow(1).cellCount,
        worksheet.columnCount,
        requestIdColumnIndex,
        statusColumnIndex,
      );

      for (const requestId of missingRequestIds) {
        const status = updatesByRequestId.get(requestId);
        if (!status) {
          continue;
        }

        const rowValues = Array.from({ length: rowWidth }, () => "N/A");
        rowValues[requestIdColumnIndex - 1] = requestId;
        rowValues[statusColumnIndex - 1] = status;

        const appendedRow = worksheet.addRow(rowValues);
        appendedRow.getCell(statusColumnIndex).alignment = {
          horizontal: "center",
        };
        appendedCount += 1;
      }
    }

    const totalUpdated = updatedCount + appendedCount;
    if (totalUpdated === 0) {
      logger.warn(
        { requestIds: Array.from(updatesByRequestId.keys()) },
        "No consolidated Excel rows matched the provided request IDs",
      );
      return 0;
    }

    const updatedBuffer = Buffer.from(
      (await workbook.xlsx.writeBuffer()) as ArrayBuffer,
    );

    const uploaded = await this.s3Service.uploadFileToKey(
      updatedBuffer,
      key,
      ExcelService.EXCEL_MIME_TYPE,
    );

    await this.preMarketRepository.updateExcelMetadata({
      type: "pre_market",
      fileUrl: uploaded.url,
      key,
      lastUpdated: new Date(),
      version: (metadata?.version || 0) + 1,
    });

    logger.info(
      { updatedCount, appendedCount, key, fileUrl: uploaded.url },
      "Updated consolidated Excel statuses in-place",
    );

    return totalUpdated;
  }

  private async ensureConsolidatedExcelMetadataForStatusUpdates(): Promise<any> {
    const metadata = await this.preMarketRepository.getExcelMetadata();
    if (this.resolveConsolidatedExcelKey(metadata)) {
      return metadata;
    }

    logger.warn(
      "Consolidated Excel metadata was missing or invalid; regenerating workbook before status update",
    );

    try {
      const buffer = await this.generateConsolidatedPreMarketExcel();
      const { url, fileName, key } = await this.uploadConsolidatedExcel(buffer);
      const totalRequests = await this.preMarketRepository.count();
      const version = (metadata?.version || 0) + 1;

      const nextMetadata = {
        type: "pre_market",
        fileName,
        fileUrl: url,
        key,
        lastUpdated: new Date(),
        totalRequests,
        version,
        generatedAt: new Date(),
      };

      await this.preMarketRepository.updateExcelMetadata(nextMetadata);
      return nextMetadata;
    }
    catch (error) {
      logger.error(
        { error },
        "Failed to bootstrap consolidated Excel metadata for status update",
      );
      return null;
    }
  }

  private resolveConsolidatedExcelKey(metadata: any): string | null {
    if (!metadata) {
      return null;
    }

    if (typeof metadata.key === "string" && metadata.key.trim().length > 0) {
      return metadata.key.trim();
    }

    if (typeof metadata.fileUrl === "string" && metadata.fileUrl.trim().length > 0) {
      return this.s3Service.extractKeyFromUrl(metadata.fileUrl);
    }

    return null;
  }

  private buildConsolidatedRequestRow(entry: any): Array<string | number> {
    const latestRequest = entry.latestRequest || {};
    const rowSource = {
      ...latestRequest,
      renterInfo: entry,
      referredByAgentInfo: entry.referredByAgentInfo,
      referredByAdminInfo: entry.referredByAdminInfo,
    };
    const buyerInterest = this.getBuyerInterestForReport(rowSource);

    return [
      latestRequest.requestId || latestRequest.requestCode || "N/A",
      this.getRenterName(rowSource),
      this.getRenterEmail(rowSource),
      this.getRenterPhone(rowSource),
      this.getReferralTag(rowSource),
      this.getQuestionnaireFlag(rowSource, [
        "lookingToPurchase",
        "isLookingToPurchase",
      ]),
      buyerInterest.purchaseTimeline,
      buyerInterest.buyerSpecialistNeeded,
      this.getQuestionnaireFlag(rowSource, [
        "renterSpecialistNeeded",
        "needRenterSpecialist",
      ]),
      this.formatDate(this.getMoveDate(rowSource, "earliest")),
      this.formatDate(this.getMoveDate(rowSource, "latest")),
      this.getPriceValue(rowSource, "min"),
      this.getPriceValue(rowSource, "max"),
      this.getBorough(rowSource),
      this.getNeighborhoods(rowSource),
      this.formatListValue(
        rowSource.bedrooms ?? rowSource.bedroomType ?? rowSource.bedroom,
      ),
      this.formatListValue(
        rowSource.bathrooms ?? rowSource.bathroomType ?? rowSource.bathroom,
      ),
      this.formatUnitFeatures(
        this.resolveFirstObject(rowSource, [
          "unitFeatures",
          "unitFeaturePreferences",
          "unitAmenities",
        ]),
      ),
      this.formatBuildingFeatures(
        this.resolveFirstObject(rowSource, [
          "buildingFeatures",
          "buildingFeaturePreferences",
          "buildingAmenities",
        ]),
      ),
      this.formatPetPolicy(
        this.resolveFirstObject(rowSource, [
          "petPolicy",
          "petPreferences",
          "petsPolicy",
        ]),
      ),
      this.formatGuarantorRequired(
        this.resolveFirstObject(rowSource, [
          "guarantorRequired",
          "guarantorRequirement",
          "guarantor",
        ]),
      ),
      this.formatListValue(
        rowSource.preferences
        ?? rowSource.preference
        ?? rowSource.specialPreferences,
      ),
      this.getMarketScope(rowSource),
      this.resolveRegisteredAgentRegistrationStatus(rowSource),
      this.resolveConsolidatedRequestStatus(entry),
      this.resolveSharedVisibilityStatus(latestRequest),
      this.formatDate(latestRequest.createdAt ?? entry.createdAt),
    ];
  }

  private resolveSharedVisibilityStatus(request: any): "True" | "False" {
    return request?.visibility === "SHARED" ? "True" : "False";
  }

  private resolveConsolidatedRequestStatus(entry: any): string {
    const latestRequest = entry.latestRequest;

    if (!latestRequest) {
      return "Registered";
    }

    if (this.isArchivedConsolidatedRequest(latestRequest)) {
      return "Archived";
    }

    const status = latestRequest.status || latestRequest.requestStatus;
    if (typeof status === "string" && status.trim().length > 0) {
      return status.trim();
    }

    return "Registered";
  }

  private resolveRegisteredAgentRegistrationStatus(request: any): "Check" | "None" {
    const registeredAgentId = this.normalizeId(
      request.referralAgentId
      ?? request.renterInfo?.referredByAgentId
      ?? request.referredByAgentId,
    );

    if (!registeredAgentId) {
      return "None";
    }

    const confirmations = Array.isArray(request.registrationDisclosureConfirmations)
      ? request.registrationDisclosureConfirmations
      : [];
    const hasRegisteredAgentConfirmation = confirmations.some(
      (confirmation: { agentId?: unknown }) => {
        const confirmationAgentId = this.normalizeId(confirmation?.agentId);
        return confirmationAgentId === registeredAgentId;
      },
    );

    return hasRegisteredAgentConfirmation ? "Check" : "None";
  }

  private isArchivedConsolidatedRequest(request: any): boolean {
    if (
      request?.isDeleted === true
      || request?.isActive === false
      || request?.status === "deleted"
      || request?.requestStatus === "deleted"
    ) {
      return true;
    }

    return (
      Array.isArray(request?.agentArchives) && request.agentArchives.length > 0
    );
  }

  private getRenterName(request: any): string {
    // Check renterInfo from aggregation $lookup
    if (request.renterInfo?.fullName) {
      return request.renterInfo.fullName;
    }
    // Check if renterId is a populated Renter document
    if (
      request.renterId
      && typeof request.renterId === "object"
      && request.renterId.fullName
    ) {
      return request.renterId.fullName;
    }
    // Fallback to legacy fields
    if (request.renterName)
      return request.renterName;
    return "N/A";
  }

  private getRenterEmail(request: any): string {
    // Check renterInfo from aggregation $lookup
    if (request.renterInfo?.email) {
      return request.renterInfo.email;
    }
    // Check if renterId is a populated Renter document
    if (
      request.renterId
      && typeof request.renterId === "object"
      && request.renterId.email
    ) {
      return request.renterId.email;
    }
    // Fallback to legacy fields
    if (request.renterEmail)
      return request.renterEmail;
    return "N/A";
  }

  private getRenterPhone(request: any): string {
    if (request.renterInfo?.phoneNumber) {
      return request.renterInfo.phoneNumber;
    }

    if (
      request.renterId
      && typeof request.renterId === "object"
      && request.renterId.phoneNumber
    ) {
      return request.renterId.phoneNumber;
    }

    if (request.renterPhone)
      return request.renterPhone;
    return "N/A";
  }

  private getReferralTag(request: any): string {
    const registrationType = this.getRenterRegistrationType(request);
    if (registrationType === "admin_referral") {
      return `${SYSTEM_DEFAULT_AGENT.fullName} | ${SYSTEM_DEFAULT_AGENT.email} (default agent)`;
    }

    const directReferralInfo = request.renterInfo?.referralInfo;
    if (
      directReferralInfo
      && (directReferralInfo.referrerName || directReferralInfo.referrerEmail)
    ) {
      return this.formatNameEmail(
        directReferralInfo.referrerName,
        directReferralInfo.referrerEmail,
      );
    }

    const referrer
      = registrationType === "admin_referral"
        ? request.referredByAdminInfo
        ?? request.renterInfo?.referredByAdmin
        ?? request.renterId?.referredByAdminId
        : registrationType === "agent_referral"
          ? request.referredByAgentInfo
          ?? request.renterInfo?.referredByAgent
          ?? request.renterId?.referredByAgentId
          : request.referredByAdminInfo
            ?? request.renterInfo?.referredByAdmin
            ?? request.referredByAgentInfo
            ?? request.renterInfo?.referredByAgent;

    return this.formatNameEmail(
      referrer?.fullName ?? referrer?.referrerName,
      referrer?.email ?? referrer?.referrerEmail,
    );
  }

  private getMarketScope(request: any): string {
    const scope = request.scope ?? request.marketScope;
    return typeof scope === "string" && scope.trim().length > 0
      ? scope.trim()
      : "N/A";
  }

  private getLocations(request: any): Array<Record<string, unknown>> {
    const candidate
      = request.locations || request.locationPreferences || request.location;

    if (!candidate) {
      return [];
    }

    if (Array.isArray(candidate)) {
      return candidate.filter(
        item => item && typeof item === "object",
      ) as Array<Record<string, unknown>>;
    }

    if (typeof candidate === "object") {
      return [candidate as Record<string, unknown>];
    }

    return [];
  }

  private getBorough(request: any): string {
    const locations = this.getLocations(request);
    if (locations.length === 0) {
      return "N/A";
    }

    const boroughs = locations
      .map((loc: any) => loc.borough || loc.boroughName || loc.area)
      .filter((value: unknown) => typeof value === "string" && value.trim())
      .map((value: string) => value.trim());

    return boroughs.length > 0
      ? Array.from(new Set(boroughs)).join(", ")
      : "N/A";
  }

  private getNeighborhoods(request: any): string {
    const locations = this.getLocations(request);
    if (locations.length === 0) {
      return "N/A";
    }

    const allNeighborhoods: string[] = [];
    for (const loc of locations) {
      const neighborhoodValue
        = (loc.neighborhoods as unknown)
          || (loc.neighborhood as unknown)
          || (loc.areas as unknown);

      if (Array.isArray(neighborhoodValue)) {
        allNeighborhoods.push(
          ...neighborhoodValue
            .filter(
              item => typeof item === "string" && item.trim().length > 0,
            )
            .map(item => item.trim()),
        );
      }
      else if (
        typeof neighborhoodValue === "string"
        && neighborhoodValue.trim().length > 0
      ) {
        allNeighborhoods.push(neighborhoodValue.trim());
      }
    }

    return allNeighborhoods.length > 0
      ? Array.from(new Set(allNeighborhoods)).join(", ")
      : "N/A";
  }

  private getRenterRegistrationType(request: any): string | undefined {
    if (request.renterInfo?.registrationType) {
      return request.renterInfo.registrationType;
    }
    if (
      request.renterId
      && typeof request.renterId === "object"
      && request.renterId.registrationType
    ) {
      return request.renterId.registrationType;
    }
    if (request.registrationType) {
      return request.registrationType;
    }
    return undefined;
  }

  private getRenterQuestionnaire(
    request: any,
  ): Record<string, unknown> | null {
    if (request.renterInfo?.questionnaire) {
      return request.renterInfo.questionnaire;
    }
    if (
      request.renterId
      && typeof request.renterId === "object"
      && request.renterId.questionnaire
    ) {
      return request.renterId.questionnaire;
    }
    return null;
  }

  private getQuestionnaireFlag(
    request: any,
    keys: string | string[],
  ): string {
    if (this.getRenterRegistrationType(request) !== "admin_referral") {
      return "N/A";
    }

    const questionnaire = this.getRenterQuestionnaire(request);
    if (!questionnaire) {
      return "N/A";
    }

    const keyList = Array.isArray(keys) ? keys : [keys];
    for (const key of keyList) {
      const value = questionnaire[key];
      if (typeof value === "boolean") {
        return value ? "Yes" : "No";
      }
    }

    return "N/A";
  }

  private getQuestionnaireValue(
    request: any,
    keys: string | string[],
  ): string {
    if (this.getRenterRegistrationType(request) !== "admin_referral") {
      return "N/A";
    }

    const questionnaire = this.getRenterQuestionnaire(request);
    if (!questionnaire) {
      return "N/A";
    }

    const keyList = Array.isArray(keys) ? keys : [keys];
    for (const key of keyList) {
      const value = questionnaire[key];
      if (typeof value === "string" && value.trim().length > 0) {
        return value.trim();
      }
    }

    return "N/A";
  }

  /**
   * Buyer interest belongs to the request when a request snapshot exists. Older
   * requests and registered renters without a request fall back to the renter
   * profile. Missing data is intentionally reported as No with no timeline.
   */
  private getBuyerInterestForReport(request: any): {
    buyerSpecialistNeeded: "Yes" | "No";
    purchaseTimeline: string;
  } {
    const requestBuyerInterest = request?.buyerInterest;
    if (typeof requestBuyerInterest?.buyerSpecialistNeeded === "boolean") {
      const needsBuyerSpecialist
        = requestBuyerInterest.buyerSpecialistNeeded;
      return {
        buyerSpecialistNeeded: needsBuyerSpecialist ? "Yes" : "No",
        purchaseTimeline:
          needsBuyerSpecialist
          && typeof requestBuyerInterest.purchaseTimeline === "string"
          && requestBuyerInterest.purchaseTimeline.trim().length > 0
            ? requestBuyerInterest.purchaseTimeline.trim()
            : "",
      };
    }

    const questionnaire = this.getRenterQuestionnaire(request);
    const needsBuyerSpecialist
      = questionnaire?.buyerSpecialistNeeded === true
        || questionnaire?.needBuyerSpecialist === true;

    return {
      buyerSpecialistNeeded: needsBuyerSpecialist ? "Yes" : "No",
      purchaseTimeline:
        needsBuyerSpecialist
        && typeof questionnaire?.purchaseTimeline === "string"
        && questionnaire.purchaseTimeline.trim().length > 0
          ? questionnaire.purchaseTimeline.trim()
          : "",
    };
  }

  private formatNameEmail(
    name: unknown,
    email: unknown,
  ): string {
    const normalizedName
      = typeof name === "string" && name.trim().length > 0 ? name.trim() : "";
    const normalizedEmail
      = typeof email === "string" && email.trim().length > 0 ? email.trim() : "";

    if (normalizedName && normalizedEmail) {
      return `${normalizedName} | ${normalizedEmail}`;
    }

    if (normalizedName) {
      return normalizedName;
    }

    if (normalizedEmail) {
      return normalizedEmail;
    }

    return "N/A";
  }

  async generateConsolidatedRenterExcel(): Promise<Buffer> {
    try {
      logger.info("Starting consolidated Renter Excel generation");

      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet("All Renters", {
        pageSetup: {
          paperSize: 9,
          orientation: "landscape",
        },
      });

      // Define headers
      const headers = [
        "Full Name",
        "Email",
        "Phone",
        "Registration Type",
        "Registered Date",
        "Account Status",
      ];

      const headerRow = worksheet.addRow(headers);
      headerRow.font = {
        bold: true,
        color: { argb: "FFFFFFFF" },
        size: 11,
      };
      headerRow.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF208094" },
      };
      headerRow.alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: true,
      };

      // Freeze header row
      worksheet.views = [
        {
          state: "frozen",
          ySplit: 1,
          activeCell: "A2",
          showGridLines: true,
        },
      ];

      const renters = await this.renterRepository.findAll();

      logger.info(
        { totalRenters: renters.length },
        "Fetched renters for Excel",
      );

      let rowCount = 1;
      for (const renter of renters) {
        const dataRow = worksheet.addRow([
          renter.fullName || "N/A",
          renter.email || "N/A",
          renter.phoneNumber || "N/A",
          this.formatRegistrationType(renter.registrationType),
          this.formatDate(renter.createdAt),
          renter.accountStatus || "N/A",
        ]);

        // Alternate row colors
        if (rowCount % 2 === 0) {
          dataRow.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFF5F5F5" },
          };
        }

        rowCount++;
      }

      // Set column widths
      const columnWidths = [18, 20, 15, 18, 15, 15];

      worksheet.columns = columnWidths.map(width => ({
        width,
      }));

      if (renters.length > 0) {
        worksheet.autoFilter = {
          from: "A1",
          to: `I${renters.length + 1}`,
        };
      }

      // Convert to buffer
      const buffer = await workbook.xlsx.writeBuffer();
      const typedBuffer = buffer as unknown as Buffer;

      logger.info(
        { size: typedBuffer.length, rows: renters.length },
        "Renter Excel buffer generated successfully",
      );

      return typedBuffer;
    }
    catch (error) {
      logger.error({ error }, "Failed to generate Renter Excel");
      throw error;
    }
  }

  async uploadConsolidatedRenterExcel(
    buffer: Buffer,
  ): Promise<{ url: string; fileName: string }> {
    try {
      const date = new Date();
      const dateStr = date.toISOString().split("T")[0];
      const timestamp = Math.floor(date.getTime() / 1000);
      const fileName = `renters_${dateStr}_${timestamp}.xlsx`;
      const folder = "uploads/renters/excel/master";

      logger.info({ fileName, folder }, "Uploading Renter Excel to S3");

      const url = await this.s3Service.uploadFile(
        buffer,
        fileName,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        folder,
      );

      logger.info({ url, fileName }, "Renter Excel uploaded successfully");

      return { url, fileName } as any;
    }
    catch (error) {
      logger.error({ error }, "Failed to upload Renter Excel to S3");
      throw error;
    }
  }

  async generateConsolidatedAgentExcel(): Promise<{
    buffer: Buffer;
    fileName: string;
  }> {
    try {
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet("All Agents");

      worksheet.pageSetup = {
        paperSize: 9,
        orientation: "landscape",
      };

      // Headers: 9 columns
      const headers = [
        "Full Name",
        "Email",
        "Phone",
        "License Number",
        "Brokerage Name",
        "Referral Code",
        "Join Date",
        "Verification status",
        "Active Status",
        "Total Referrals",
        "Secondary Email",
        "CRM (Yes/No)",
      ];

      const headerRow = worksheet.addRow(headers);

      headerRow.font = {
        bold: true,
        color: { argb: "FFFFFFFF" },
        size: 11,
      };

      headerRow.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF208094" },
      };

      headerRow.alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: true,
      };

      worksheet.views = [
        {
          state: "frozen",
          ySplit: 1,
          activeCell: "A2",
          showGridLines: true,
        },
      ];

      // Fetch agents with user data from repository
      const agents = await this.agentRepository.findAll();

      logger.info({ agentCount: agents.length }, "Fetched agents for Excel");

      let rowCount = 1;

      for (const agent of agents) {
        // Extract user info from populated userId
        const userInfo = agent.userId as any;

        const dataRow = worksheet.addRow([
          userInfo?.fullName || "N/A",
          userInfo?.email || "N/A",
          userInfo?.phoneNumber || "N/A",
          agent.licenseNumber || "N/A",
          agent.brokerageName || "N/A",
          userInfo?.referralCode || "N/A",
          agent.createdAt
            ? new Date(agent.createdAt).toLocaleDateString()
            : "N/A",
          userInfo?.emailVerified ? "Verified" : "Not Verified",
          agent.isActive ? "Active" : "Inactive",
          agent.totalRentersReferred || 0,
          agent.secondaryEmail || "",
          agent.secondaryEmail && agent.secondaryEmailIsCrm ? "Yes" : "No",
        ]);

        // Alternating row colors
        if (rowCount % 2 === 0) {
          dataRow.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFF5F5F5" },
          };
        }

        rowCount++;
      }

      worksheet.columns = [
        { width: 20 },
        { width: 28 },
        { width: 15 },
        { width: 18 },
        { width: 22 },
        { width: 15 },
        { width: 15 },
        { width: 12 },
        { width: 15 },
      ];

      if (agents.length > 0) {
        worksheet.autoFilter = {
          from: "A1",
          to: `I${agents.length + 1}`,
        };
      }

      // Generate buffer
      const buffer = await workbook.xlsx.writeBuffer();
      const typedBuffer = buffer as unknown as Buffer;

      const date = new Date();
      const dateStr = date.toISOString().split("T")[0];
      const timestamp = Math.floor(date.getTime() / 1000);
      const fileName = `agents_${dateStr}_${timestamp}.xlsx`;

      logger.info(
        { fileName, agentCount: agents.length },
        "Generated agent Excel",
      );

      return { buffer: typedBuffer, fileName };
    }
    catch (error) {
      logger.error(
        { error: error instanceof Error ? error.message : String(error) },
        "Error generating agent Excel",
      );
      throw error;
    }
  }

  /**
   * ✅ Upload Agent Excel to S3
   */
  async uploadConsolidatedAgentExcel(
    buffer: Buffer,
  ): Promise<{ url: string; fileName: string }> {
    try {
      const date = new Date();
      const dateStr = date.toISOString().split("T")[0];
      const timestamp = Math.floor(date.getTime() / 1000);
      const fileName = `agents_${dateStr}_${timestamp}.xlsx`;
      const folder = "uploads/agents/excel/master";

      logger.info({ fileName, folder }, "Uploading Agent Excel to S3");

      const url = await this.s3Service.uploadFile(
        buffer,
        fileName,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        folder,
      );

      logger.info({ url, fileName }, "Agent Excel uploaded successfully");

      return { url, fileName } as any;
    }
    catch (error) {
      logger.error({ error }, "Failed to upload Agent Excel to S3");
      throw error;
    }
  }

  // ============================================
  // HELPER METHODS (Add to ExcelService)
  // ============================================

  /**
   * Format registration type for display
   */
  private formatRegistrationType(type: string): string {
    const types: Record<string, string> = {
      normal: "Direct Registration",
      agent_referral: "Agent Referral",
      admin_referral: "Admin Passwordless",
    };
    return types[type] || type;
  }

  /**
   * Helper: Format date for Excel
   */
  private formatDate(date: Date | undefined): string {
    if (!date)
      return "N/A";
    try {
      const d = new Date(date);
      return d.toISOString().split("T")[0];
    }
    catch {
      return "N/A";
    }
  }

  private getMoveDate(
    request: any,
    key: "earliest" | "latest",
  ): Date | undefined {
    const aliases
      = key === "earliest"
        ? [
            ["movingDateRange", "earliest"],
            ["movingDateRange", "from"],
            ["moveDateRange", "earliest"],
            ["moveDateRange", "from"],
            ["moveInDate", "earliest"],
            ["moveInDate", "from"],
          ]
        : [
            ["movingDateRange", "latest"],
            ["movingDateRange", "to"],
            ["moveDateRange", "latest"],
            ["moveDateRange", "to"],
            ["moveInDate", "latest"],
            ["moveInDate", "to"],
          ];

    for (const path of aliases) {
      const value = this.getValueByPath(request, path);
      if (!value) {
        continue;
      }

      const parsed = new Date(value as string | number | Date);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed;
      }
    }

    return undefined;
  }

  private getPriceValue(request: any, key: "min" | "max"): number | string {
    const aliases
      = key === "min"
        ? [
            ["priceRange", "min"],
            ["budgetRange", "min"],
            ["minPrice"],
            ["priceMin"],
            ["budgetMin"],
          ]
        : [
            ["priceRange", "max"],
            ["budgetRange", "max"],
            ["maxPrice"],
            ["priceMax"],
            ["budgetMax"],
          ];

    for (const path of aliases) {
      const value = this.getValueByPath(request, path);
      const numeric
        = typeof value === "number"
          ? value
          : typeof value === "string"
            ? Number(value)
            : Number.NaN;

      if (Number.isFinite(numeric)) {
        return numeric;
      }
    }

    return "N/A";
  }

  private getValueByPath(source: any, path: string[]): unknown {
    let current: unknown = source;

    for (const segment of path) {
      if (!current || typeof current !== "object") {
        return undefined;
      }
      current = (current as Record<string, unknown>)[segment];
    }

    return current;
  }

  private resolveFirstObject(
    source: any,
    keys: string[],
  ): Record<string, unknown> | undefined {
    for (const key of keys) {
      const value = source[key];
      if (value && typeof value === "object" && !Array.isArray(value)) {
        return value as Record<string, unknown>;
      }
    }

    return undefined;
  }

  private formatListValue(value: unknown): string {
    if (value === null || value === undefined) {
      return "N/A";
    }

    if (Array.isArray(value)) {
      const normalized = value
        .map(item => this.normalizeCellValue(item))
        .filter(item => item.length > 0);
      return normalized.length > 0 ? normalized.join(", ") : "N/A";
    }

    if (typeof value === "string") {
      return value.trim().length > 0 ? value.trim() : "N/A";
    }

    if (typeof value === "number" || typeof value === "boolean") {
      return String(value);
    }

    if (typeof value === "object") {
      const normalized = this.normalizeCellValue(value);
      return normalized.length > 0 ? normalized : "N/A";
    }

    return "N/A";
  }

  private findColumnIndexByHeader(
    worksheet: ExcelJS.Worksheet,
    headerName: string,
  ): number | null {
    const headerRow = worksheet.getRow(1);
    for (let column = 1; column <= headerRow.cellCount; column += 1) {
      const value = this.normalizeCellValue(headerRow.getCell(column).value);
      if (value.toLowerCase() === headerName.toLowerCase()) {
        return column;
      }
    }

    return null;
  }

  private normalizeCellValue(value: unknown): string {
    if (value === null || value === undefined) {
      return "";
    }

    if (
      typeof value === "string"
      || typeof value === "number"
      || typeof value === "boolean"
    ) {
      return String(value).trim();
    }

    if (value instanceof Date) {
      return value.toISOString().split("T")[0];
    }

    if (typeof value === "object") {
      const objectValue = value as {
        text?: string;
        richText?: Array<{ text?: string }>;
        result?: unknown;
      };

      if (typeof objectValue.text === "string") {
        return objectValue.text.trim();
      }

      if (Array.isArray(objectValue.richText)) {
        return objectValue.richText
          .map(part => part.text || "")
          .join("")
          .trim();
      }

      if (objectValue.result !== undefined) {
        return this.normalizeCellValue(objectValue.result);
      }
    }

    return String(value).trim();
  }

  private normalizeId(value: unknown): string | null {
    if (!value) {
      return null;
    }

    if (typeof value === "string") {
      return value.trim() || null;
    }

    if (typeof value === "object") {
      const objectValue = value as {
        _id?: unknown;
        toHexString?: () => string;
        toString?: () => string;
      };

      const nestedId = objectValue._id;
      if (nestedId && nestedId !== value) {
        return this.normalizeId(nestedId);
      }

      if (typeof objectValue.toHexString === "function") {
        const normalized = objectValue.toHexString();
        return normalized.trim() || null;
      }

      if (typeof objectValue.toString === "function") {
        const normalized = objectValue.toString();
        return normalized && normalized !== "[object Object]" ? normalized : null;
      }
    }

    return null;
  }

  /**
   * Helper: Serialize objects to string
   */
  private serializeObject(obj: any): string {
    if (!obj)
      return "N/A";
    if (typeof obj === "string")
      return obj;
    if (typeof obj === "object") {
      if (Array.isArray(obj)) {
        return obj.join(", ");
      }
      return Object.values(obj).join(", ");
    }
    return String(obj);
  }

  private formatFeatureFlags(
    source: Record<string, unknown> | undefined | null,
    features: Array<{ label: string; keys: string[] }>,
  ): string {
    if (!source || typeof source !== "object") {
      return "N/A";
    }

    const enabled = features
      .filter(({ keys }) => keys.some(key => this.isEnabledFlag(source[key])))
      .map(({ label }) => label);

    if (enabled.length === 0) {
      return "N/A";
    }

    return enabled.join(", ");
  }

  private formatUnitFeatures(source: Record<string, unknown> | undefined | null) {
    return this.formatFeatureFlags(source, [
      {
        label: "Laundry in Unit",
        keys: ["laundryInUnit", "inUnitLaundry", "hasLaundryInUnit"],
      },
      {
        label: "Private Outdoor Space",
        keys: ["privateOutdoorSpace", "outdoorSpace", "privateOutdoor"],
      },
      {
        label: "Dishwasher",
        keys: ["dishwasher", "hasDishwasher"],
      },
    ]);
  }

  private formatBuildingFeatures(
    source: Record<string, unknown> | undefined | null,
  ) {
    return this.formatFeatureFlags(source, [
      { label: "Doorman", keys: ["doorman", "hasDoorman"] },
      { label: "Elevator", keys: ["elevator", "hasElevator"] },
      {
        label: "Laundry in Building",
        keys: ["laundryInBuilding", "buildingLaundry", "hasBuildingLaundry"],
      },
    ]);
  }

  private formatPetPolicy(
    source: Record<string, unknown> | undefined | null,
  ) {
    return this.formatFeatureFlags(source, [
      { label: "Cats Allowed", keys: ["catsAllowed", "allowCats", "catFriendly"] },
      { label: "Dogs Allowed", keys: ["dogsAllowed", "allowDogs", "dogFriendly"] },
    ]);
  }

  private formatGuarantorRequired(
    source: Record<string, unknown> | undefined | null,
  ) {
    return this.formatFeatureFlags(source, [
      {
        label: "Personal Guarantor",
        keys: ["personalGuarantor", "requiresPersonalGuarantor"],
      },
      {
        label: "Third-Party Guarantor",
        keys: ["thirdPartyGuarantor", "requiresThirdPartyGuarantor"],
      },
    ]);
  }

  private isEnabledFlag(value: unknown): boolean {
    if (value === true) {
      return true;
    }

    if (typeof value === "string") {
      const normalized = value.trim().toLowerCase();
      return normalized === "true" || normalized === "yes" || normalized === "1";
    }

    if (typeof value === "number") {
      return value === 1;
    }

    return false;
  }

  /**
   * Helper: Group requests by month
   */
  private groupByMonth(requests: any[]): Map<string, any[]> {
    const grouped = new Map<string, any[]>();

    for (const request of requests) {
      const date = new Date(request.createdAt);
      const monthKey = `${date.getFullYear()}-${String(
        date.getMonth() + 1,
      ).padStart(2, "0")}`;

      if (!grouped.has(monthKey)) {
        grouped.set(monthKey, []);
      }
      grouped.get(monthKey)!.push(request);
    }

    return new Map(
      [...grouped.entries()].sort((a, b) => b[0].localeCompare(a[0])),
    );
  }

  async generatePreMarketListingsWithAgentsExcel(): Promise<Buffer> {
    try {
      logger.info("Starting Pre-Market Listings Excel generation with agents");

      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet("All Listings", {
        pageSetup: {
          paperSize: 9,
          orientation: "landscape",
        },
      });

      // Define headers
      const headers = [
        "Listing ID",
        "Request ID",
        "Request Name",
        "Renter Name",
        "Renter Email",
        "Renter Phone",
        "Price Min",
        "Price Max",
        "Bedrooms",
        "Bathrooms",
        "Locations",
        "Status",
        "Grant-Access Agents",
        "Free-Access Agents",
        "Paid-Access Agents",
        "Pending Requests",
        "Rejected Requests",
        "Total Access Count",
        "Created Date",
      ];

      // Add header row with styling
      const headerRow = worksheet.addRow(headers);
      headerRow.font = {
        bold: true,
        color: { argb: "FFFFFFFF" },
        size: 11,
      };
      headerRow.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF208094" },
      };
      headerRow.alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: true,
      };

      // Freeze header row
      worksheet.views = [
        {
          state: "frozen",
          ySplit: 1,
          activeCell: "A2",
          showGridLines: true,
        },
      ];

      // Fetch ALL listings with complete data including grant-access agents
      const listingsData
        = await this.preMarketRepository.getAllListingsWithAllData();

      logger.info(
        { totalListings: listingsData.length },
        "Fetched listings with agent data for Excel",
      );

      // Add data rows
      let rowCount = 1;
      for (const listingData of listingsData) {
        const listing = listingData.listing;
        const renter = listingData.renter;
        const breakdown = listingData.accessBreakdown;
        const agents = listingData.agents;

        const formatAgentDetails = (agentsList: any[]): string => {
          if (!agentsList || agentsList.length === 0)
            return "None";
          return agentsList
            .map((a: any) => {
              const parts = [];
              if (a.name)
                parts.push(a.name);
              if (a.email)
                parts.push(a.email);
              if (a.phone)
                parts.push(a.phone);
              if (a.licenseNumber)
                parts.push(`Lic: ${a.licenseNumber}`);
              if (a.brokerageName)
                parts.push(`Brokerage: ${a.brokerageName}`);
              return parts.join(" | ");
            })
            .join("\n");
        };

        const grantAccessAgents = agents.confirmed.filter(
          (a: any) => a.accessType === "grant_access",
        );
        const freeAccessAgents = agents.confirmed.filter(
          (a: any) => a.accessType === "free",
        );
        const paidAccessAgents = agents.confirmed.filter(
          (a: any) => a.accessType === "paid",
        );

        const grantAccessDetails = formatAgentDetails(grantAccessAgents);
        const freeAccessDetails = formatAgentDetails(freeAccessAgents);
        const paidAccessDetails = formatAgentDetails(paidAccessAgents);
        const pendingDetails = formatAgentDetails(agents.pending);
        const rejectedDetails = formatAgentDetails(agents.rejected);

        const dataRow = worksheet.addRow([
          listing.id || "N/A",
          listing.requestId || "N/A",
          listing.requestName || "N/A",
          renter?.name || "N/A",
          renter?.email || "N/A",
          renter?.phone || "N/A",
          listing.priceRange?.min || 0,
          listing.priceRange?.max || 0,
          this.formatListValue(listing.bedrooms),
          this.formatListValue(listing.bathrooms),
          this.serializeLocations(listing.locations),
          listing.status || "N/A",
          grantAccessDetails, // ← Now with FULL details
          freeAccessDetails, // ← Now with FULL details
          paidAccessDetails, // ← Now with FULL details
          pendingDetails, // ← Now with FULL details
          rejectedDetails,
          breakdown.totalConfirmed || 0,
          this.formatDate(listing.createdAt),
        ]);

        // Alternate row colors
        if (rowCount % 2 === 0) {
          dataRow.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFF5F5F5" },
          };
        }

        rowCount++;
      }

      // Set column widths
      const columnWidths = [
        12, // Listing ID
        15, // Request ID
        18, // Request Name
        15, // Renter Name
        18, // Renter Email
        15, // Renter Phone
        10, // Price Min
        10, // Price Max
        10, // Bedrooms
        10, // Bathrooms
        20, // Locations
        12, // Status
        20, // Grant-Access Agents
        20, // Free-Access Agents
        20, // Paid-Access Agents
        18, // Pending Requests
        18, // Rejected Requests
        15, // Total Access Count
        15, // Created Date
      ];

      worksheet.columns = columnWidths.map(width => ({ width }));

      // Add auto filter if data exists
      if (listingsData.length > 0) {
        worksheet.autoFilter = {
          from: "A1",
          to: `U${listingsData.length + 1}`,
        };
      }

      // Create Summary Sheet
      const summarySheet = workbook.addWorksheet("Summary");

      summarySheet.addRow(["PRE-MARKET LISTINGS SUMMARY"]);
      summarySheet.addRow([]);

      summarySheet.addRow(["Total Listings", listingsData.length]);

      // Calculate totals
      let totalGrantAccess = 0;
      let totalFreeAccess = 0;
      let totalPaidAccess = 0;
      let totalPending = 0;
      let totalRejected = 0;

      for (const listing of listingsData) {
        totalGrantAccess += listing.accessBreakdown.grantAccessAgents || 0;
        totalFreeAccess += listing.accessBreakdown.freeAccess || 0;
        totalPaidAccess += listing.accessBreakdown.paidAccess || 0;
        totalPending += listing.accessBreakdown.pendingRequests || 0;
        totalRejected += listing.accessBreakdown.rejectedRequests || 0;
      }

      summarySheet.addRow([]);
      summarySheet.addRow(["AGENT ACCESS BREAKDOWN"]);
      summarySheet.addRow(["Grant-Access Agents", totalGrantAccess]);
      summarySheet.addRow(["Free-Access Agents", totalFreeAccess]);
      summarySheet.addRow(["Paid-Access Agents", totalPaidAccess]);
      summarySheet.addRow(["Pending Requests", totalPending]);
      summarySheet.addRow(["Rejected Requests", totalRejected]);

      summarySheet.addRow([]);
      summarySheet.addRow(["Report Generated", new Date().toLocaleString()]);

      // Set summary sheet column widths
      summarySheet.columns = [{ width: 25 }, { width: 15 }];

      // Format summary sheet header
      const headerCell = summarySheet.getCell("A1");
      headerCell.font = { bold: true, size: 14 };

      // Generate buffer
      const buffer = await workbook.xlsx.writeBuffer();
      const typedBuffer = buffer as unknown as Buffer;

      logger.info(
        { size: typedBuffer.length, listings: listingsData.length },
        "Pre-Market Listings Excel buffer generated successfully",
      );

      return typedBuffer;
    }
    catch (error) {
      logger.error({ error }, "Failed to generate Pre-Market Listings Excel");
      throw error;
    }
  }

  /**
   * Upload Pre-Market Listings Excel to S3
   */
  async uploadPreMarketListingsExcel(
    buffer: Buffer,
  ): Promise<{ url: string; fileName: string; key: string }> {
    try {
      // Generate filename with date and timestamp
      const date = new Date();
      const dateStr = date.toISOString().split("T")[0];
      const timestamp = Math.floor(date.getTime() / 1000);
      const fileName = `Agent_Request_Engagement_${dateStr}_${timestamp}.xlsx`;
      const folder = "uploads/pre-market/excel/listings";

      logger.info(
        { fileName, folder },
        "Uploading Pre-Market Listings Excel to S3",
      );

      const uploaded = await this.s3Service.uploadFile(
        buffer,
        fileName,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        folder,
      );

      logger.info(
        { url: uploaded.url, key: uploaded.key, fileName },
        "Pre-Market Listings Excel uploaded successfully",
      );

      return { url: uploaded.url, fileName, key: uploaded.key };
    }
    catch (error) {
      logger.error(
        { error },
        "Failed to upload Pre-Market Listings Excel to S3",
      );
      throw error;
    }
  }

  /**
   * Helper: Serialize array to string
   */
  private serializeArray(arr: any): string {
    if (!arr)
      return "N/A";
    if (Array.isArray(arr)) {
      if (typeof arr[0] === "string") {
        return arr.join(", ");
      }
      else if (typeof arr[0] === "object" && arr[0].name) {
        return arr.map((item: any) => item.name).join(", ");
      }
    }
    return "N/A";
  }

  private serializeLocations(locations: any): string {
    if (!locations || locations.length === 0)
      return "N/A";

    return locations
      .map((loc: any) => {
        const parts: string[] = [];

        // Add borough name
        if (loc.borough) {
          parts.push(loc.borough);
        }

        // Add neighborhoods in parentheses
        if (
          loc.neighborhoods
          && Array.isArray(loc.neighborhoods)
          && loc.neighborhoods.length > 0
        ) {
          const neighborhoods = loc.neighborhoods.join(", ");
          parts.push(`(${neighborhoods})`);
        }

        return parts.join(" ");
      })
      .filter((item: string) => item.length > 0) // Remove empty entries
      .join("; "); // Separate multiple locations with semicolon
  }
}
