using UnrealBuildTool;
using System.Collections.Generic;
public class EchoesOfUnityEditorTarget : TargetRules
{
    public EchoesOfUnityEditorTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Editor;
        DefaultBuildSettings = BuildSettingsVersion.V5;
        ExtraModuleNames.Add("EchoesOfUnity");
    }
}
