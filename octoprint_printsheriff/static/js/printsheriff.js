$(function () {
    function PrintSheriffViewModel(parameters) {
        var self = this;
        self.settings = parameters[0];
        self.overlay = null;
        self.overlayObserver = null;

        self.threshold = function () {
            try {
                var value = parseFloat(self.settings.settings.plugins.printsheriff.threshold());
                return isNaN(value) ? 0.5 : value;
            } catch (error) {
                return 0.5;
            }
        };

        self.COLLAPSE_STORAGE_KEY = "printSheriffOverlayCollapsed";

        self.isCollapsed = function () {
            try {
                return window.localStorage.getItem(self.COLLAPSE_STORAGE_KEY) === "1";
            } catch (error) {
                return false;
            }
        };

        // Folds the overlay down to just the rainbow meter bar so it stops occupying camera view.
        self.setCollapsed = function (collapsed) {
            if (!self.overlay) {
                return;
            }
            self.overlay.classList.toggle("printsheriff-overlay-collapsed", collapsed);
            self.overlay.setAttribute("aria-expanded", collapsed ? "false" : "true");
            self.overlay.title = collapsed ? "Click to expand PrintSheriff overlay" : "Click to fold PrintSheriff overlay";
            try {
                window.localStorage.setItem(self.COLLAPSE_STORAGE_KEY, collapsed ? "1" : "0");
            } catch (error) {
                // localStorage unavailable (e.g. private browsing) - collapse state just won't persist.
            }
        };

        self.toggleCollapsed = function () {
            self.setCollapsed(!self.overlay.classList.contains("printsheriff-overlay-collapsed"));
        };

        self.ensureOverlay = function () {
            if (self.overlay && document.body.contains(self.overlay)) {
                return;
            }
            self.overlay = null;

            var webcamImage = document.getElementById("webcam_image");
            if (!webcamImage) {
                return;
            }
            var container = webcamImage.parentElement;
            if (!container) {
                return;
            }
            if (window.getComputedStyle(container).position === "static") {
                container.style.position = "relative";
            }

            self.overlay = document.createElement("div");
            self.overlay.className = "printsheriff-overlay printsheriff-overlay-hidden";
            self.overlay.setAttribute("role", "button");
            self.overlay.setAttribute("tabindex", "0");
            self.overlay.setAttribute("aria-label", "PrintSheriff status overlay. Click or press Enter to fold or unfold.");
            self.overlay.textContent = "PrintSheriff: waiting for capture";
            self.overlay.addEventListener("click", self.toggleCollapsed);
            self.overlay.addEventListener("keydown", function (event) {
                if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
                    event.preventDefault();
                    self.toggleCollapsed();
                }
            });
            container.appendChild(self.overlay);
            self.setCollapsed(self.isCollapsed());
        };

        self.renderOverlay = function (state, symbol, headline, detail, probability) {
            self.ensureOverlay();
            if (!self.overlay) {
                return;
            }

            self.overlay.classList.remove(
                "printsheriff-overlay-hidden",
                "printsheriff-overlay-good",
                "printsheriff-overlay-warning",
                "printsheriff-overlay-alert",
                "printsheriff-overlay-unavailable"
            );
            self.overlay.classList.add("printsheriff-overlay-" + state);

            var symbolNode = document.createElement("span");
            symbolNode.className = "printsheriff-overlay-symbol";
            symbolNode.setAttribute("aria-hidden", "true");
            symbolNode.textContent = symbol;

            var headerNode = document.createElement("div");
            headerNode.className = "printsheriff-overlay-header";
            headerNode.appendChild(symbolNode);
            headerNode.appendChild(document.createTextNode(" " + headline));

            self.overlay.replaceChildren(headerNode);

            if (typeof probability === "number" && !isNaN(probability)) {
                var clampedProb = Math.max(0, Math.min(1, probability));
                var percentVal = Math.round(clampedProb * 100);
                var threshVal = Math.max(0, Math.min(100, Math.round(self.threshold() * 100)));

                var meterNode = document.createElement("div");
                meterNode.className = "printsheriff-meter";
                meterNode.setAttribute("role", "progressbar");
                meterNode.setAttribute("aria-valuenow", percentVal);
                meterNode.setAttribute("aria-valuemin", "0");
                meterNode.setAttribute("aria-valuemax", "100");
                meterNode.setAttribute("title", "Failure risk: " + percentVal + "% (Threshold: " + threshVal + "%)");

                var thresholdNode = document.createElement("div");
                thresholdNode.className = "printsheriff-meter-threshold";
                thresholdNode.style.left = threshVal + "%";
                thresholdNode.setAttribute("title", "Threshold: " + threshVal + "%");

                var markerNode = document.createElement("div");
                markerNode.className = "printsheriff-meter-marker";
                markerNode.style.left = percentVal + "%";

                meterNode.appendChild(thresholdNode);
                meterNode.appendChild(markerNode);
                self.overlay.appendChild(meterNode);
            }

            if (detail) {
                var detailNode = document.createElement("span");
                detailNode.className = "printsheriff-overlay-detail";
                detailNode.textContent = detail;
                self.overlay.appendChild(detailNode);
            }

            // Kept outside the collapsible content so folded state doesn't silence screen readers.
            var srStatusNode = document.createElement("span");
            srStatusNode.className = "printsheriff-sr-status sr-only";
            srStatusNode.setAttribute("aria-live", "polite");
            srStatusNode.textContent = detail ? headline + ". " + detail : headline;
            self.overlay.appendChild(srStatusNode);
        };

        self.onStartup = function () {
            self.ensureOverlay();
            self.overlayObserver = new MutationObserver(self.ensureOverlay);
            self.overlayObserver.observe(document.body, {childList: true, subtree: true});
        };

        self.noticeStyles = {
            success: {state: "good", symbol: "\u2713", pnotify: "success"},
            warning: {state: "warning", symbol: "\u26a0", pnotify: "warning"},
            info: {state: "unavailable", symbol: "\u2139", pnotify: "notice"}
        };

        self.renderNotice = function (message, level) {
            var style = self.noticeStyles[level] || self.noticeStyles.info;
            self.renderOverlay(style.state, style.symbol, "PrintSheriff", message);
            return style;
        };

        self.showNotice = function (message, level, extras) {
            extras = extras || {};
            var style = self.renderNotice(message, level);
            if (extras.command) {
                self.showHostCommandDialog(message, extras);
                return style;
            }
            new PNotify({
                title: style.symbol + " PrintSheriff",
                text: message,
                type: style.pnotify,
                hide: true,
                delay: 6000
            });
            return style;
        };

        self.copyHostCommand = function (command, button) {
            var onCopied = function () {
                if (!button) {
                    return;
                }
                button.textContent = "Copied";
                button.setAttribute("aria-label", "Command copied to clipboard");
                var original = button.getAttribute("data-original-label") || "Copy";
                window.setTimeout(function () {
                    button.textContent = original;
                    button.setAttribute("aria-label", original);
                }, 2000);
            };
            var onFailed = function () {
                if (button) {
                    button.textContent = "Copy failed";
                    button.setAttribute("aria-label", "Copy failed; select the command and copy it manually");
                }
            };
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(command).then(onCopied).catch(onFailed);
                return;
            }
            var field = document.createElement("textarea");
            field.value = command;
            field.setAttribute("readonly", "readonly");
            field.style.position = "fixed";
            field.style.left = "-9999px";
            document.body.appendChild(field);
            field.select();
            try {
                if (document.execCommand("copy")) {
                    onCopied();
                } else {
                    onFailed();
                }
            } catch (error) {
                onFailed();
            }
            document.body.removeChild(field);
        };

        self.appendCommandStep = function (dialog, heading, command, copyLabel) {
            var step = document.createElement("div");
            step.className = "printsheriff-host-command-step";

            var label = document.createElement("p");
            label.className = "printsheriff-host-command-step-title";
            label.textContent = heading;

            var row = document.createElement("div");
            row.className = "printsheriff-host-command-row";

            var commandBox = document.createElement("pre");
            commandBox.className = "printsheriff-host-command";
            commandBox.textContent = command;

            var copyButton = document.createElement("button");
            copyButton.type = "button";
            copyButton.className = "btn";
            copyButton.textContent = copyLabel;
            copyButton.setAttribute("data-original-label", copyLabel);
            copyButton.setAttribute("aria-label", copyLabel);
            copyButton.addEventListener("click", function () {
                self.copyHostCommand(command, copyButton);
            });

            row.appendChild(commandBox);
            row.appendChild(copyButton);
            step.appendChild(label);
            step.appendChild(row);
            dialog.appendChild(step);
            return copyButton;
        };

        self.showHostCommandDialog = function (message, extras) {
            extras = extras || {};
            var command = extras.command;
            var existing = document.getElementById("printsheriff-host-command-dialog");
            if (existing) {
                existing.remove();
            }

            var overlay = document.createElement("div");
            overlay.id = "printsheriff-host-command-dialog";
            overlay.className = "printsheriff-host-command-overlay";
            overlay.setAttribute("role", "dialog");
            overlay.setAttribute("aria-modal", "true");
            overlay.setAttribute("aria-labelledby", "printsheriff-host-command-title");
            overlay.setAttribute("aria-describedby", "printsheriff-host-command-message");

            var dialog = document.createElement("div");
            dialog.className = "printsheriff-host-command-dialog";

            var title = document.createElement("h3");
            title.id = "printsheriff-host-command-title";
            title.textContent = extras.commandLabel || "Install OpenBLAS";

            var body = document.createElement("p");
            body.id = "printsheriff-host-command-message";
            body.textContent = message;

            dialog.appendChild(title);
            dialog.appendChild(body);

            var sshUser = extras.sshUser || "pi";
            var sshHost = extras.sshHost;
            var sshCommand = sshHost ? ("ssh " + sshUser + "@" + sshHost) : ("ssh " + sshUser + "@<octoprint-ip>");
            var sshHeading = sshHost
                ? "1. From another computer, SSH in as " + sshUser + ":"
                : "1. From another computer, SSH in as " + sshUser + " (use this machine's IP):";
            var firstCopy = self.appendCommandStep(dialog, sshHeading, sshCommand, "Copy SSH");
            self.appendCommandStep(
                dialog,
                "2. Then install OpenBLAS and restart OctoPrint:",
                command,
                "Copy install"
            );

            var hint = document.createElement("p");
            hint.className = "printsheriff-host-command-hint";
            hint.textContent = "Enter the SSH and sudo passwords in that terminal. PrintSheriff will not collect a password or run these commands from the browser.";
            dialog.appendChild(hint);

            var actions = document.createElement("div");
            actions.className = "printsheriff-host-command-actions";

            var closeButton = document.createElement("button");
            closeButton.type = "button";
            closeButton.className = "btn";
            closeButton.textContent = "Close";
            closeButton.addEventListener("click", function () {
                overlay.remove();
            });
            actions.appendChild(closeButton);
            dialog.appendChild(actions);

            overlay.addEventListener("click", function (event) {
                if (event.target === overlay) {
                    overlay.remove();
                }
            });
            overlay.addEventListener("keydown", function (event) {
                if (event.key === "Escape") {
                    overlay.remove();
                }
            });

            overlay.appendChild(dialog);
            document.body.appendChild(overlay);
            firstCopy.focus();
        };

        self.onAfterBinding = function () {
            // Live plugin messages are lost if no browser tab was open when they fired
            // (e.g. after a headless restart), so fetch whatever was last cached server-side.
            OctoPrint.simpleApiGet("printsheriff").done(function (response) {
                if (response.status) {
                    self.handleStatus(response.status);
                }
                if (response.notice) {
                    self.renderNotice(response.notice, response.notice_level);
                    if (response.command) {
                        self.showHostCommandDialog(response.notice, {
                            command: response.command,
                            commandLabel: response.command_label,
                            sshUser: response.ssh_user,
                            sshHost: response.ssh_host
                        });
                    }
                }
            });
        };

        self.handleStatus = function (data) {
            var percentage = (data.probability * 100).toFixed(1) + "%";
            var isFailed = data.probability >= self.threshold();

            var detailParts = [];
            if (isFailed) {
                if (typeof data.failed_frames === "number" && typeof data.window_size === "number") {
                    detailParts.push("Failed frames: " + data.failed_frames + "/" + data.window_size);
                } else {
                    detailParts.push("Consecutive failed frames: " + data.consecutive_failed_frames);
                }
            }
            if (data.inference_mode === "local") {
                detailParts.push("Local inference");
                if (data.model_available === false) {
                    detailParts.push("model unavailable");
                }
                if (typeof data.inference_ms === "number") {
                    detailParts.push(data.inference_ms.toFixed(0) + " ms");
                }
                if (typeof data.uploaded_frames === "number") {
                    detailParts.push("uploaded: " + data.uploaded_frames);
                }
            }
            var detail = detailParts.join(" \u00b7 ");

            if (data.alerted) {
                self.renderOverlay("alert", "\u2715", "FAILURE: " + percentage + " fail risk", detail, data.probability);
            } else if (isFailed) {
                self.renderOverlay("warning", "\u26a0", "FAILED: " + percentage + " fail risk", detail, data.probability);
            } else {
                self.renderOverlay("good", "\u2713", "OK (" + percentage + " fail risk)", detail, data.probability);
            }

            var status = "Failed probability: " + percentage;
            if (typeof data.failed_frames === "number" && typeof data.window_size === "number") {
                status += " | Failed frames: " + data.failed_frames + "/" + data.window_size;
            } else {
                status += " | Consecutive failed frames: " + data.consecutive_failed_frames;
            }
            new PNotify({
                title: (isFailed ? "\u26a0 " : "\u2713 ") + "PrintSheriff",
                text: status,
                type: isFailed ? "warning" : "notice",
                hide: true,
                delay: 2500
            });
        };

        self.onDataUpdaterPluginMessage = function (plugin, data) {
            if (plugin !== "printsheriff" || !data) {
                return;
            }

            if (data.type === "status") {
                self.handleStatus(data);
                return;
            }

            if (data.type === "failure_alert") {
                new PNotify({
                    title: "\u2715 PrintSheriff",
                    text: data.message,
                    type: "error",
                    hide: false
                });
                return;
            }

            if (data.type === "notice") {
                self.showNotice(data.message, data.level, {
                    command: data.command,
                    commandLabel: data.command_label,
                    sshUser: data.ssh_user,
                    sshHost: data.ssh_host
                });
            }
        };
    }

    OCTOPRINT_VIEWMODELS.push({
        construct: PrintSheriffViewModel,
        dependencies: ["settingsViewModel"],
        elements: []
    });
});
