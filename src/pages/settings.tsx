import { Layout } from "../components/layout";
import DarkModeToggle from "../components/dark_mode_toggle";

function Settings() {
    return (
        <Layout>
            <div className="p-12">
                <h2 className="mb-8 text-3xl font-bold">Settings</h2>
                <div className="flex flex-col gap-6">
                    <div className="flex items-center justify-between rounded-md border border-gray-300 p-4 dark:border-slate-600">
                        <div>
                            <p className="font-semibold">Dark Mode</p>
                            <p className="text-sm text-gray-500 dark:text-gray-400">
                                Toggle between light and dark theme
                            </p>
                        </div>
                        <DarkModeToggle />
                    </div>
                </div>
            </div>
        </Layout>
    );
}

export default Settings;
