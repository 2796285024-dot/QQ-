/**
 * QQ 群 00:00 极速打卡脚本（精简两步版：仅保留「打卡 -> 立即打卡」）
 * 适用于安卓 AutoX.js / AutoJs6
 *
 * 【使用提示】 
 * - 若发现某天还是进早了，把 DELAY_AFTER_MIDNIGHT_MS 适当调大（如 400 或 500）。
 */

"auto";

// ==================== 基础配置区 ====================
var CONFIG = {
    // false = 00:00 准时抢打卡；true = 立即测试（会先等 2 秒方便你切回 QQ）
    DEBUG_MODE: false,

    // 过了 00:00:00 后延迟多少毫秒再点「打卡」（默认 250ms，防止手机比 QQ 服务器快导致进到昨天页面）
    // 如果偶尔还是进到昨天页面，可调大到 400~600
    DELAY_AFTER_MIDNIGHT_MS: 370,

    // 点击按压时长（毫秒）
    TAP_DURATION_MS: 30,

    // 点完「打卡」后等待卡片弹起的初始时间（毫秒）
    POPUP_WAIT_MS: 125,

    // 0 点触发后最长持续抢点时间（毫秒）
    CHECKIN_TIMEOUT_MS: 5000
};

var QQ_PACKAGE = "com.tencent.mobileqq";
var ENTRY_XY = null;

// ==================== 主流程 ====================
function main() {
    auto.waitFor();
    device.wakeUpIfNeeded();
    device.keepScreenOn(180 * 1000);

    try {
        if (CONFIG.DEBUG_MODE) {
            console.log("调试模式：2 秒后执行两步打卡，请确保当前在 QQ「+」面板界面");
            sleep(2000);
        }

        // 1. 提前锁定 QQ 内「打卡」图标的精确坐标
        ENTRY_XY = lockCheckinEntryCoords();
        console.log("已锁定坐标(" + ENTRY_XY[0] + "," + ENTRY_XY[1] + ")，等待 00:00:" + CONFIG.DELAY_AFTER_MIDNIGHT_MS + "ms...");

        // 2. 毫秒级精准倒计时至 00:00:00 + DELAY_AFTER_MIDNIGHT_MS
        if (!CONFIG.DEBUG_MODE) {
            if (!waitUntilMidnight()) {
                return;
            }
        }

        // 3. 第一步：准时点击「打卡」
        tapXY(ENTRY_XY[0], ENTRY_XY[1]);
        console.log("Step1 已点入口：" + formatNow());

        // 4. 第二步：卡片弹起后极速完成打卡（若误进昨天页面则自动重进）
        var success = burstClickImmediate();
        if (success) {
            console.log("完成！时间：" + formatNow());
        } else {
            console.log("点击流程结束：" + formatNow());
        }
    } catch (e) {
        console.error("脚本异常：" + e);
    } finally {
        device.cancelKeepingAwake();
    }
}

// ==================== 核心函数 ====================

function lockCheckinEntryCoords() {
    var icon = packageName(QQ_PACKAGE).text("打卡").findOnce() ||
        packageName(QQ_PACKAGE).desc("打卡").findOnce();
    if (icon) {
        var b = icon.bounds();
        if (b && b.width() > 0 && b.height() > 0 && b.centerY() > device.height * 0.5) {
            var offsetY = Math.round(device.height * 0.025);
            return [b.centerX(), Math.max(0, b.centerY() - offsetY)];
        }
    }
    return [Math.round(device.width * 0.615), Math.round(device.height * 0.845)];
}

function waitUntilMidnight() {
    var now = new Date();
    var target = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        0, 0, 0, 0
    );

    if (now.getHours() === 0 && now.getMinutes() === 0 && now.getSeconds() <= 5) {
        return true;
    }

    // 改为 00:00:00 之后延迟 DELAY_AFTER_MIDNIGHT_MS 再触发
    var triggerTime = target.getTime() + CONFIG.DELAY_AFTER_MIDNIGHT_MS;
    var remain = triggerTime - Date.now();

    if (remain > 15 * 60 * 1000) {
        console.log("距离 00:00 还有 " + Math.round(remain / 60000) + " 分钟，请在 23:59 启动");
        return false;
    }

    while (true) {
        remain = triggerTime - Date.now();
        if (remain <= 0) {
            break;
        } else if (remain > 3000) {
            sleep(500);
        } else if (remain > 200) {
            sleep(20);
        }
    }
    return true;
}

/**
 * 第二步：点击「立即打卡」，并在刚进页面就检测到昨天缓存页时自动关闭重开
 */
function burstClickImmediate() {
    var startTime = Date.now();
    var safeX = Math.round(device.width * 0.72);
    var btnY_withMusic = Math.round(device.height * 0.805);
    var btnY_bottom = Math.round(device.height * 0.892);

    var hasClickedImmediate = false;
    var reopenedForStalePage = 0;
    var retriedEntry = false;
    var round = 0;

    sleep(CONFIG.POPUP_WAIT_MS);

    while (Date.now() - startTime < CONFIG.CHECKIN_TIMEOUT_MS) {
        round++;

        // 1. 优先在 QQ 下半区找「立即打卡」按钮
        var btn = findQQCheckinButton();
        if (btn) {
            clickNodeAndCoords(btn);
            hasClickedImmediate = true;
            console.log("Step2 命中QQ按钮：" + formatNow());
            sleep(220);
            if (isCheckinConfirmed()) {
                return true;
            }
            continue;
        }

        // 2. 检查是否出现了「今日已成功打卡」页面
        if (isCheckinConfirmed()) {
            // 如果还没点过「立即打卡」就看到了已打卡，说明进早了还停在上一天页面！
            if (!hasClickedImmediate && !CONFIG.DEBUG_MODE && reopenedForStalePage < 2) {
                reopenedForStalePage++;
                console.log("检测到停留在上一天页面，自动关闭重开第" + reopenedForStalePage + "次：" + formatNow());
                reopenCheckinCard();
                sleep(CONFIG.POPUP_WAIT_MS);
                continue;
            }
            // 已经点过「立即打卡」后才看到成功页 -> 真正打卡成功！
            return true;
        }

        // 3. 若超过 1 秒仍停在「+」面板未弹窗，补点一次「打卡」图标
        if (!retriedEntry && (Date.now() - startTime > 1000) &&
            (packageName(QQ_PACKAGE).text("语音通话").findOnce() ||
                packageName(QQ_PACKAGE).text("接龙").findOnce())) {
            retriedEntry = true;
            tapXY(ENTRY_XY[0], ENTRY_XY[1]);
            console.log("Step1 补点入口：" + formatNow());
            sleep(300);
            continue;
        }

        // 4. 控件未读到时，双位置坐标补点（兼容有/无「一起听歌」两种高度）
        tapXY(safeX, btnY_withMusic);
        sleep(60);
        tapXY(safeX, btnY_bottom);
        hasClickedImmediate = true;
        console.log("Step2 双位置补点第" + round + "轮：" + formatNow());

        sleep(160);
    }

    return hasClickedImmediate && isCheckinConfirmed();
}

/**
 * 关闭上一天的旧卡片，并重新点开「打卡」拉取新一天页面
 */
function reopenCheckinCard() {
    back();
    sleep(220);

    // 如果返回后「+」面板收起了，先点一次右下角「+」再点「打卡」
    var hasPanel = packageName(QQ_PACKAGE).text("打卡").findOnce() ||
        packageName(QQ_PACKAGE).text("语音通话").findOnce();
    if (!hasPanel) {
        tapXY(device.width * 0.915, device.height * 0.963);
        sleep(300);
    }

    tapXY(ENTRY_XY[0], ENTRY_XY[1]);
    console.log("已重新点击「打卡」刷新页面：" + formatNow());
}

function findQQCheckinButton() {
    var list = packageName(QQ_PACKAGE).textMatches(/^(立即打卡|去打卡|马上打卡)$/).find();
    if (!list || list.empty()) {
        list = packageName(QQ_PACKAGE).descMatches(/^(立即打卡|去打卡|马上打卡)$/).find();
    }
    if (!list || list.empty()) {
        return null;
    }
    for (var i = 0; i < list.size(); i++) {
        var node = list.get(i);
        var b = node.bounds();
        if (b && b.width() > 0 && b.height() > 0 && b.centerY() > device.height * 0.65) {
            return node;
        }
    }
    return null;
}

function clickNodeAndCoords(node) {
    var p = node;
    while (p && !p.clickable()) {
        p = p.parent();
    }
    if (p && p.clickable()) {
        p.click();
    }
    var b = node.bounds();
    if (b && b.width() > 0 && b.height() > 0) {
        tapXY(b.centerX(), b.centerY());
    }
}

function isCheckinConfirmed() {
    var done = packageName(QQ_PACKAGE).textContains("今日已成功打卡").findOnce() ||
        packageName(QQ_PACKAGE).textContains("群内排名").findOnce() ||
        packageName(QQ_PACKAGE).textContains("打卡成功").findOnce() ||
        packageName(QQ_PACKAGE).textMatches(/^(已打卡|今日已打卡)$/).findOnce();
    return done !== null;
}

function tapXY(x, y) {
    press(Math.round(x), Math.round(y), CONFIG.TAP_DURATION_MS);
}

function formatNow() {
    var d = new Date();
    function pad(n, len) {
        var s = String(n);
        while (s.length < (len || 2)) {
            s = "0" + s;
        }
        return s;
    }
    return pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" +
        pad(d.getSeconds()) + "." + pad(d.getMilliseconds(), 3);
}

main();