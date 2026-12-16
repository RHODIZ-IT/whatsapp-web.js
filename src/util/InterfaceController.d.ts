import * as puppeteer from 'puppeteer';

/**
 * Interface Controller
 *
 * Declaration for InterfaceController.js (round 3): without it a strict
 * TypeScript consumer dies with TS7016 on the import in index.d.ts.
 * The shapes are the ones the implementation really takes and returns;
 * page-side results stay unknown instead of a faked precise type.
 */
declare class InterfaceController {
    constructor(props: { pupPage: puppeteer.Page });

    pupPage: puppeteer.Page;

    /** Opens the Chat Window */
    openChatWindow(chatId: string): Promise<unknown>;

    /** Opens the Chat Drawer */
    openChatDrawer(chatId: string): Promise<void>;

    /** Opens the Chat Search */
    openChatSearch(chatId: string): Promise<void>;

    /** Opens or Scrolls the Chat Window to the position of the message */
    openChatWindowAt(msgId: string): Promise<void>;

    /** Opens the Message Drawer */
    openMessageDrawer(msgId: string): Promise<void>;

    /** Closes the Right Drawer */
    closeRightDrawer(): Promise<void>;

    /** Get all Features */
    getFeatures(): Promise<unknown>;

    /** Check if Feature is enabled */
    checkFeatureStatus(feature: string): Promise<boolean>;

    /** Enable Features */
    enableFeatures(features: string[]): Promise<void>;

    /** Disable Features */
    disableFeatures(features: string[]): Promise<void>;
}

export = InterfaceController;
